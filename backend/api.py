"""The web requests the desktop interface calls (FastAPI).

Every request needs the header `Authorization: Bearer <token>`. The token is
made fresh at each launch and only the app knows it, so other programs on the
computer cannot use the AI or read documents.
"""

import json
import secrets
import shutil
import threading
import uuid

import psutil
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend import VERSION
from sino_edge import config
from backend.engine import Engine

# Where the interface runs: Vite in development, the Tauri web view when installed.
ALLOWED_ORIGINS = ["http://localhost:1420", "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]


class AskRequest(BaseModel):
    doc_id: str
    question: str = Field(min_length=1, max_length=2000)
    k: int = Field(default=3, ge=1, le=10)


class ActiveModel(BaseModel):
    id: str


def create_app(engine: Engine, token: str) -> FastAPI:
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
        if not name.lower().endswith(".pdf"):
            raise HTTPException(400, "Only PDF files can be imported")
        doc_id = uuid.uuid4().hex
        with open(engine.pdf_path(doc_id), "wb") as out:
            shutil.copyfileobj(file.file, out)
        size = engine.pdf_path(doc_id).stat().st_size
        doc = engine.store.add_document(doc_id, name, size)
        threading.Thread(target=engine.index_document, args=(doc_id,), daemon=True).start()
        return doc

    @app.get("/documents/{doc_id}", dependencies=auth)
    def get_document(doc_id: str):
        doc = engine.store.get_document(doc_id)
        if doc is None:
            raise HTTPException(404, "Document not found")
        return doc

    @app.delete("/documents/{doc_id}", dependencies=auth, status_code=204)
    def delete_document(doc_id: str):
        if engine.store.get_document(doc_id) is None:
            raise HTTPException(404, "Document not found")
        engine.delete_document(doc_id)

    # --- questions (streamed, one JSON object per line) --------------------
    @app.post("/ask", dependencies=auth)
    def ask(req: AskRequest):
        doc = engine.store.get_document(req.doc_id)
        if doc is None:
            raise HTTPException(404, "Document not found")
        if doc["status"] != "indexed":
            raise HTTPException(409, "This document is not ready yet")
        lines = (json.dumps(e) + "\n" for e in engine.ask(req.doc_id, req.question, req.k))
        return StreamingResponse(lines, media_type="application/x-ndjson")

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

    # --- live stats for the Performance screen -----------------------------
    @app.get("/stats", dependencies=auth)
    def stats():
        return {
            "memory_mb": round(process.memory_info().rss / 1e6),
            "cpu_percent": round(process.cpu_percent(None) / psutil.cpu_count(), 1),  # share of the whole CPU
            "threads": config.N_THREADS,
            "active_model": engine.active_llm_id(),
            "model_loaded": engine._llm is not None,
            "model_load_s": engine.llm_load_seconds,
        }

    return app

