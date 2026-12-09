"""The web requests the desktop interface calls (FastAPI).

Every request needs the header `Authorization: Bearer <token>`. The token is
made fresh at each launch and only the app knows it, so other programs on the
computer cannot use the AI or read documents.
"""

import asyncio
import io
import json
import secrets
import shutil
import threading
import time
import urllib.request
import uuid
import wave
from pathlib import Path

import numpy as np

import psutil
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend import VERSION
from backend.paths import RELEASES_API, WEBSITE
from sino_edge import config
from backend.engine import Engine
from backend.readers import check_supported

# Where the interface runs: Vite in development, the Tauri web view when installed.
ALLOWED_ORIGINS = ["http://localhost:1420", "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]


class AskRequest(BaseModel):
    doc_id: str
    chat_id: str | None = None  # None = start a new chat
    question: str = Field(min_length=1, max_length=2000)
    k: int = Field(default=3, ge=1, le=10)


class ActiveModel(BaseModel):
    id: str


class SettingsBody(BaseModel):
    preload: bool


def create_app(engine: Engine, token: str, guard=None) -> FastAPI:
    app = FastAPI(title="SINO Edge backend", version=VERSION, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["*"], allow_headers=["*"])
    process = psutil.Process()
    process.cpu_percent(None)  # first call starts the measurement

    def check_token(authorization: str = Header(default="")):
        if not secrets.compare_digest(authorization, f"Bearer {token}"):
            raise HTTPException(401, "Missing or wrong token")

    auth = [Depends(check_token)]

    @app.get("/health", dependencies=auth)
    def health():
        models = {m["id"]: m["installed"] for m in engine.models()}
        return {"status": "ok", "version": VERSION, "models": models,
                "ready": models.get("emb", False) and models.get(engine.active_llm_id(), False)}

    # --- documents ---------------------------------------------------------
    @app.get("/documents", dependencies=auth)
    def list_documents():
        return engine.store.list_documents()

    @app.post("/documents", dependencies=auth, status_code=201)
    def import_document(file: UploadFile = File(...)):
        name = file.filename or "document.pdf"
        try:
            check_supported(name)
        except ValueError as e:
            raise HTTPException(400, str(e))
        doc_id = uuid.uuid4().hex
        path = engine.doc_path(doc_id, Path(name).suffix)
        with open(path, "wb") as out:
            shutil.copyfileobj(file.file, out)
        size = path.stat().st_size
        doc = engine.store.add_document(doc_id, name, size)
        threading.Thread(target=engine.index_document, args=(doc_id,), daemon=True).start()
        return doc

    @app.get("/documents/{doc_id}", dependencies=auth)
    def get_document(doc_id: str):
        doc = engine.store.get_document(doc_id)
        if doc is None:
            raise HTTPException(404, "Document not found")
        return doc

    @app.delete("/documents/{doc_id}", dependencies=auth)
    def delete_document(doc_id: str):
        if engine.store.get_document(doc_id) is None:
            raise HTTPException(404, "Document not found")
        return {"deleted_chats": engine.delete_document(doc_id)}

    # --- questions (streamed, one JSON object per line) --------------------
    @app.post("/ask", dependencies=auth)
    async def ask(req: AskRequest):
        doc = engine.store.get_document(req.doc_id)
        if doc is None:
            raise HTTPException(404, "Document not found")
        if doc["status"] != "indexed":
            raise HTTPException(409, "This document is not ready yet")
        if req.chat_id is None:
            title = req.question if len(req.question) <= 60 else req.question[:57].rstrip() + "…"
            chat_id = engine.store.create_chat(req.doc_id, title)
        else:
            chat = engine.store.get_chat(req.chat_id)
            if chat is None:
                raise HTTPException(404, "Chat not found")
            if chat["doc_id"] != req.doc_id:
                raise HTTPException(409, "This chat belongs to another document")
            chat_id = req.chat_id
        engine.store.add_message(chat_id, "user", req.question)

        # The answer is generated in a worker thread and handed over through a queue.
        # If the app stops listening (Stop button, window closed), `cancel` is set: the
        # worker stops after the current word and always frees the model for the next question.
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        cancel = threading.Event()

        def produce():
            sources, parts, finished, last_word_at = None, [], False, None
            gen = engine.ask(req.doc_id, req.question, req.k)
            try:
                for e in gen:
                    if cancel.is_set():
                        break
                    if e["type"] == "sources":
                        sources = e["sources"]
                    elif e["type"] == "token":
                        parts.append(e["text"])
                        last_word_at = time.time()
                    elif e["type"] == "done":  # complete answer: save it with its sources and timings
                        e["message_id"] = engine.store.add_message(chat_id, "assistant", e["text"], sources, e["metrics"])
                        finished = True
                    loop.call_soon_threadsafe(queue.put_nowait, e)
            finally:
                gen.close()  # leaves the model lock even when stopped early
                if not finished and parts and cancel.is_set():  # stopped: keep what was shown
                    engine.store.add_message(chat_id, "assistant", "".join(parts).strip() + " …", sources, None, last_word_at)
                loop.call_soon_threadsafe(queue.put_nowait, None)

        threading.Thread(target=produce, daemon=True).start()

        async def stream():
            try:
                yield json.dumps({"type": "chat", "chat_id": chat_id}) + "\n"
                while (e := await queue.get()) is not None:
                    yield json.dumps(e) + "\n"
            finally:
                cancel.set()  # the app stopped listening, or the answer is complete

        return StreamingResponse(stream(), media_type="application/x-ndjson")

    # --- chats -------------------------------------------------------------
    @app.post("/transcribe/warm", dependencies=auth, status_code=202)
    def warm_voice():
        """The microphone just opened: get the voice model ready while the user speaks."""
        engine.warm_voice()
        return {"ok": True}

    @app.post("/transcribe", dependencies=auth)
    def transcribe(audio: UploadFile = File(...)):
        """A voice question (WAV recorded by the app) -> text. Runs on this computer only."""
        data = audio.file.read(MAX_VOICE_BYTES + 1)
        if len(data) > MAX_VOICE_BYTES:
            raise HTTPException(413, "The recording is too long (60 seconds at most).")
        try:
            samples = read_wav_16k(data)
        except Exception:
            raise HTTPException(400, "This recording could not be read. Please try again.")
        if len(samples) < 16000 * 0.3:
            raise HTTPException(400, "The recording is too short. Hold the button and speak.")
        start = time.perf_counter()
        try:
            text = engine.transcribe(samples)
        except FileNotFoundError as e:
            raise HTTPException(409, str(e))
        return {"text": text, "seconds": round(time.perf_counter() - start, 2),
                "audio_seconds": round(len(samples) / 16000, 1)}

    @app.get("/chats", dependencies=auth)
    def list_chats():
        return engine.store.list_chats()

    @app.get("/chats/{chat_id}", dependencies=auth)
    def get_chat(chat_id: str):
        chat = engine.store.get_chat(chat_id)
        if chat is None:
            raise HTTPException(404, "Chat not found")
        return chat

    @app.delete("/chats/{chat_id}", dependencies=auth, status_code=204)
    def delete_chat(chat_id: str):
        if not engine.store.delete_chat(chat_id):
            raise HTTPException(404, "Chat not found")

    # --- models ------------------------------------------------------------
    @app.get("/models", dependencies=auth)
    def models():
        return engine.models()

    @app.put("/models/active", dependencies=auth)
    def set_active(body: ActiveModel):
        try:
            engine.set_active_llm(body.id)
        except KeyError:
            raise HTTPException(404, "Unknown model")
        except (ValueError, FileNotFoundError) as e:
            raise HTTPException(409, str(e))
        return engine.models()

    @app.post("/models/{model_id}/download", dependencies=auth, status_code=202)
    def download_model(model_id: str):
        try:
            engine.start_download(model_id)
        except KeyError:
            raise HTTPException(404, "Unknown model")
        except (ValueError, RuntimeError) as e:
            raise HTTPException(409, str(e))
        return engine.models()

    @app.delete("/models/{model_id}/download", dependencies=auth)
    def cancel_download(model_id: str):
        engine.cancel_download(model_id)
        return engine.models()

    @app.delete("/models/{model_id}", dependencies=auth)
    def delete_model(model_id: str):
        try:
            engine.delete_model(model_id)
        except KeyError:
            raise HTTPException(404, "Unknown model")
        except ValueError as e:
            raise HTTPException(409, str(e))
        return engine.models()

    @app.get("/storage", dependencies=auth)
    def storage():
        return engine.storage()

    @app.get("/answers", dependencies=auth)
    def recent_answers(limit: int = 20):
        return engine.store.recent_answers(limit)

    # --- live stats for the Performance screen -----------------------------
    @app.get("/stats", dependencies=auth)
    def stats():
        mem = psutil.virtual_memory()
        return {
            "memory_mb": round(process.memory_info().rss / 1e6),
            "cpu_percent": round(process.cpu_percent(None) / psutil.cpu_count(), 1),  # share of the whole CPU
            "system_memory_mb": round(mem.total / 1e6),
            "system_memory_used_percent": mem.percent,
            "threads": config.N_THREADS,
            "cpu_cores": psutil.cpu_count(logical=False),
            "active_model": engine.active_llm_id(),
            "model_loaded": engine._llm is not None,
            "model_load_s": round(engine.llm_load_seconds, 2) if engine.llm_load_seconds else None,
            "internet": guard.summary() if guard else None,
        }

    # --- settings kept by the backend ----------------------------------------
    @app.get("/settings", dependencies=auth)
    def get_settings():
        return {"preload": engine.preload_enabled()}

    @app.put("/settings", dependencies=auth)
    def put_settings(body: SettingsBody):
        engine.store.set_setting("preload", "1" if body.preload else "0")
        if body.preload:
            engine.warm_up()
        return {"preload": engine.preload_enabled()}

    @app.get("/update", dependencies=auth)
    def check_update():
        """Only when the user clicks "Check for updates": ask GitHub for the newest version.
        Nothing about the user is sent. Counted like any internet use (Settings)."""
        try:
            req = urllib.request.Request(RELEASES_API, headers={"User-Agent": "SINO-Edge", "Accept": "application/vnd.github+json"})
            with urllib.request.urlopen(req, timeout=10) as res:
                latest = json.load(res)["tag_name"].lstrip("v")
        except Exception as e:
            raise HTTPException(503, f"Could not check for updates: {e}") from e
        return {"current": VERSION, "latest": latest, "available": _version(latest) > _version(VERSION), "url": WEBSITE}

    return app


MAX_VOICE_BYTES = 60 * 16000 * 2 + 1024  # 60 s of 16 kHz 16-bit mono WAV


def read_wav_16k(data: bytes) -> np.ndarray:
    """16-bit PCM WAV (any rate, mono or stereo) -> float32 mono at 16 kHz, as Whisper expects."""
    with wave.open(io.BytesIO(data), "rb") as w:
        if w.getsampwidth() != 2:
            raise ValueError("16-bit WAV expected")
        channels, rate = w.getnchannels(), w.getframerate()
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0
    if channels > 1:
        pcm = pcm.reshape(-1, channels).mean(axis=1)
    if rate != 16000 and len(pcm):
        n = max(1, round(len(pcm) * 16000 / rate))
        pcm = np.interp(np.linspace(0, len(pcm) - 1, n), np.arange(len(pcm)), pcm).astype(np.float32)
    return pcm


def _version(v: str) -> tuple[int, ...]:
    """'0.10.2' -> (0, 10, 2), so versions compare as numbers."""
    return tuple(int(x) for x in v.split("-")[0].split(".") if x.isdigit())

