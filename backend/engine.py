"""The AI part of the backend: indexing PDFs and answering questions.

Reuses the course code unchanged:
  sino_edge.document  -> read the PDF, 500/100 chunks
  sino_edge.retrieval -> hybrid search (MiniLM + BM25)
  sino_edge.llm       -> load Qwen GGUF on the CPU

The answer prompt is the app's own (backend/prompt.py): friendlier, formatted, and
it passes on the PDF's clickable links. The benchmark keeps sino_edge.rag's prompt.

Only difference from Streamlit: MiniLM runs through llama.cpp (GGUF) instead of
PyTorch, so the installer stays small. Same vectors (cosine 1.0000, D-23).
"""

import hashlib
import json
import os
import shutil
import struct
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path
from urllib.parse import unquote, urlparse

import numpy as np
from llama_cpp import LLAMA_POOLING_TYPE_MEAN, Llama

from sino_edge import config
from sino_edge.document import Chunk, chunk_pages
from sino_edge.llm import Generation, load_llm
from sino_edge.retrieval import Retriever

from backend.links import Link, links_for, read_links
from backend.paths import DEFAULT_LLM, MODEL_SOURCE, MODELS, model_info
from backend.readers import SUPPORTED, read_document, unit_for
from backend.prompt import APP_MAX_TOKENS, build_messages, is_small_talk, small_talk_messages, tidy_answer
from backend.store import Store


class GGUFEmbedder:
    """MiniLM through llama.cpp, with the same .encode() as SentenceTransformer."""

    def __init__(self, path: Path):
        self.llm = Llama(model_path=str(path), embedding=True, pooling_type=LLAMA_POOLING_TYPE_MEAN,
                         n_ctx=512, n_batch=512, n_ubatch=512, n_threads=config.N_THREADS,
                         n_gpu_layers=0, verbose=False)
        self.lock = threading.Lock()  # one text at a time; questions can slip in between indexing chunks

    def encode(self, texts: list[str], normalize_embeddings: bool = True) -> np.ndarray:
        out = []
        for t in texts:
            with self.lock:
                out.append(self.llm.embed(t))
        arr = np.array(out, dtype=np.float32)
        if normalize_embeddings:
            arr /= np.linalg.norm(arr, axis=1, keepdims=True)
        return arr


class StoredRetriever(Retriever):
    """The course Retriever, built from saved embeddings instead of embedding again."""

    def __init__(self, embedder, chunks: list[Chunk], matrix: np.ndarray, mode: str | None = None):
        from sino_edge.retrieval import BM25

        self.embedder = embedder
        self.chunks = chunks
        self.mode = mode or config.SEARCH_MODE
        self.matrix = matrix
        self.bm25 = BM25([c.text for c in chunks])


def _read_message(f) -> dict:
    """One length-prefixed JSON message from the voice worker (backend/stt_worker.py)."""
    head = f.read(4)
    if len(head) < 4:
        raise EOFError("voice worker closed")
    n = struct.unpack("<I", head)[0]
    body = f.read(n)
    if len(body) < n:
        raise EOFError("voice worker closed")
    return json.loads(body)


def _sha256(path: Path, cancel: threading.Event) -> str:
    """Fingerprint of a file, to check a download is complete and unchanged."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(4 << 20):
            if cancel.is_set():
                return ""
            h.update(block)
    return h.hexdigest()


class Engine:
    def __init__(self, store: Store, data_dir: Path, models_dir: Path, model_source: str | None = None):
        self.store = store
        self.data_dir = data_dir
        self.models_dir = models_dir
        self.model_source = model_source or MODEL_SOURCE  # where models are downloaded from (https://... or file://...)
        self.downloads: dict[str, dict] = {}  # model id -> {"done", "total", "error", "cancel"}
        self.docs_dir = data_dir / "documents"
        self.index_dir = data_dir / "index"
        self.docs_dir.mkdir(parents=True, exist_ok=True)
        self.index_dir.mkdir(parents=True, exist_ok=True)

        self._embedder: GGUFEmbedder | None = None
        self._embedder_lock = threading.Lock()
        self._llm: Llama | None = None
        self._llm_id: str | None = None
        self.llm_load_seconds: float | None = None
        self.llm_lock = threading.Lock()  # llama.cpp handles one answer at a time
        self._retrievers: dict[str, StoredRetriever] = {}
        self._links: dict[str, dict[int, list[Link]]] = {}  # doc id -> clickable links by page
        self._stt: subprocess.Popen | None = None  # Whisper worker, started on the first voice question
        self._stt_lock = threading.Lock()

    # --- warm-up (Phase 9) -----------------------------------------------------
    def preload_enabled(self) -> bool:
        return self.store.get_setting("preload", "1") == "1"

    def warm_up(self) -> None:
        """Load the search model and the active language model in the background,
        so the first question does not wait ~1.5 s for loading. Skipped if turned off
        in Settings or if the models are not downloaded yet."""
        if not self.preload_enabled():
            return

        def load():
            try:
                if self.model_path("emb").exists():
                    self.embedder()
                if self.model_path(self.active_llm_id()).exists():
                    with self.llm_lock:  # a question asked meanwhile simply waits for it
                        self._get_llm()
                if self.model_path("stt").exists():  # voice: live text from the first word
                    with self._stt_lock:
                        self._stt_worker()
            except Exception:
                pass  # the question itself will report the problem

        threading.Thread(target=load, daemon=True).start()

    # --- models ------------------------------------------------------------
    def model_path(self, model_id: str) -> Path:
        return self.models_dir / model_info(model_id)["file"]

    def active_llm_id(self) -> str:
        return self.store.get_setting("active_llm", DEFAULT_LLM)

    def set_active_llm(self, model_id: str) -> None:
        if model_info(model_id)["kind"] != "llm":
            raise ValueError("Not a language model")
        if not self.model_path(model_id).exists():
            raise FileNotFoundError(f"{model_info(model_id)['quant']} is not downloaded")
        self.store.set_setting("active_llm", model_id)
        with self.llm_lock:  # waits for a running answer, then frees the old model
            self._llm, self._llm_id = None, None
        self.warm_up()

    def models(self) -> list[dict]:
        active = self.active_llm_id()
        out = []
        for m in MODELS:
            p = self.models_dir / m["file"]
            d = self.downloads.get(m["id"])
            public = {k: v for k, v in m.items() if k != "magic"}  # bytes: internal only
            out.append({**public, "installed": p.exists(),
                        "size_bytes": p.stat().st_size if p.exists() else m["size_bytes"],
                        "active": m["id"] == active,
                        "loaded": m["id"] == self._llm_id or (m["kind"] == "embedding" and self._embedder is not None)
                        or (m["kind"] == "speech" and self._stt is not None),
                        "download": {"done": d["done"], "total": d["total"], "checking": d.get("checking", False)} if d and not d["error"] else None,
                        "download_error": d["error"] if d else None})
        return out

    # --- model downloads ----------------------------------------------------
    def start_download(self, model_id: str) -> None:
        info = model_info(model_id)
        if self.model_path(model_id).exists():
            raise ValueError(f"{info['quant']} is already downloaded")
        if model_id in self.downloads and not self.downloads[model_id]["error"]:
            raise ValueError(f"{info['quant']} is already downloading")
        self.downloads[model_id] = {"done": 0, "total": info["size_bytes"], "error": None,
                                    "cancel": threading.Event()}
        threading.Thread(target=self._download, args=(model_id,), daemon=True).start()

    def cancel_download(self, model_id: str) -> None:
        d = self.downloads.get(model_id)
        if d and not d["error"]:
            d["cancel"].set()

    def _download(self, model_id: str) -> None:
        """Download to <file>.part, check it is a GGUF file, then rename. Progress in self.downloads."""
        info, state = model_info(model_id), self.downloads[model_id]
        final = self.model_path(model_id)
        part = final.with_name(final.name + ".part")
        url = f"{self.model_source.rstrip('/')}/{info['file']}"
        try:
            if url.startswith("file://"):
                src = Path(unquote(urlparse(url).path))
                try:  # same disk: a hard link is instant and uses no extra space
                    os.link(src, part)
                    state["done"] = state["total"] = src.stat().st_size
                except OSError:
                    with open(src, "rb") as f:
                        state["total"] = src.stat().st_size
                        self._copy(f, part, state)
            else:
                req = urllib.request.Request(url, headers={"User-Agent": "SINO-Edge"})
                with urllib.request.urlopen(req, timeout=30) as res:
                    state["total"] = int(res.headers.get("Content-Length") or info["size_bytes"])
                    self._copy(res, part, state)
            if state["cancel"].is_set():
                raise InterruptedError("Download cancelled")
            with open(part, "rb") as f:
                if f.read(4) != info.get("magic", b"GGUF"):
                    raise ValueError("The downloaded file is not the expected model file")
            state["checking"] = True  # the interface shows "Checking…"
            if _sha256(part, state["cancel"]) != info["sha256"]:
                if state["cancel"].is_set():
                    raise InterruptedError("Download cancelled")
                raise ValueError("The downloaded file is damaged (checksum mismatch). Please try again.")
            os.replace(part, final)
            del self.downloads[model_id]
            self.warm_up()  # e.g. the first model just arrived: get it ready
        except Exception as e:
            part.unlink(missing_ok=True)
            if isinstance(e, InterruptedError):
                self.downloads.pop(model_id, None)  # cancelled by the user: no error to show
            else:
                state["error"] = str(e) or type(e).__name__

    @staticmethod
    def _copy(src, dest: Path, state: dict) -> None:
        with open(dest, "wb") as out:
            while not state["cancel"].is_set():
                block = src.read(1 << 20)  # 1 MB at a time
                if not block:
                    break
                out.write(block)
                state["done"] += len(block)

    def delete_model(self, model_id: str) -> None:
        info = model_info(model_id)
        if info["kind"] == "embedding":
            raise ValueError("The search model is required and cannot be deleted")
        if model_id == self.active_llm_id():
            raise ValueError("This model is in use. Switch to another model first.")
        if info["kind"] == "speech":
            with self._stt_lock:
                self._stop_stt()  # free the file before deleting it (Windows locks open files)
        self.model_path(model_id).unlink(missing_ok=True)
        self.downloads.pop(model_id, None)

    # --- storage -------------------------------------------------------------
    def storage(self) -> dict:
        def size(folder: Path) -> int:
            return sum(f.stat().st_size for f in folder.rglob("*") if f.is_file()) if folder.exists() else 0

        return {"models_bytes": sum(m["size_bytes"] for m in self.models() if m["installed"]),
                "documents_bytes": size(self.docs_dir) + size(self.index_dir) + (self.data_dir / "sino.db").stat().st_size,
                "free_bytes": shutil.disk_usage(self.data_dir).free,
                "data_dir": str(self.data_dir), "models_dir": str(self.models_dir)}

    def embedder(self) -> GGUFEmbedder:
        with self._embedder_lock:
            if self._embedder is None:
                path = self.model_path("emb")
                if not path.exists():
                    raise FileNotFoundError("The MiniLM search model is not downloaded")
                self._embedder = GGUFEmbedder(path)
            return self._embedder

    def _get_llm(self) -> Llama:
        """Call with llm_lock held. Loads the active model the first time (about 1-2 s)."""
        model_id = self.active_llm_id()
        if self._llm is None or self._llm_id != model_id:
            self._llm = None
            start = time.perf_counter()
            self._llm = load_llm(self.model_path(model_id))
            self.llm_load_seconds = time.perf_counter() - start
            self._llm_id = model_id
        return self._llm

    # --- voice questions (speech to text) --------------------------------------
    def transcribe(self, audio: np.ndarray) -> str:
        """English speech (float32, mono, 16 kHz) to text, on this computer only.
        Whisper runs in its own process (backend/stt_worker.py: why), started on the
        first voice question and kept: about 0.2-0.5 s per short question, CPU only."""
        data = np.ascontiguousarray(audio, dtype="<f4").tobytes()
        with self._stt_lock:
            for attempt in (1, 2):  # if the worker died, start a new one once
                worker = self._stt_worker()
                try:
                    worker.stdin.write(struct.pack("<I", len(data)) + data)
                    worker.stdin.flush()
                    answer = _read_message(worker.stdout)
                    break
                except (BrokenPipeError, OSError, EOFError):
                    self._stop_stt()
                    if attempt == 2:
                        raise RuntimeError("The voice engine stopped. Please try again.")
        if "error" in answer:
            raise RuntimeError(answer["error"])
        return answer["text"]

    def warm_voice(self) -> None:
        """Start the voice worker in the background (called when recording starts),
        so loading it overlaps with the user speaking."""
        if not self.model_path("stt").exists():
            return

        def start():
            try:
                with self._stt_lock:
                    self._stt_worker()
            except Exception:
                pass  # transcribe() will report the problem

        threading.Thread(target=start, daemon=True).start()

    def _stt_worker(self) -> subprocess.Popen:
        """Call with _stt_lock held."""
        if self._stt is not None and self._stt.poll() is None:
            return self._stt
        path = self.model_path("stt")
        if not path.exists():
            raise FileNotFoundError("The voice model is not downloaded. Download it in Models.")
        threads = str(min(4, config.N_THREADS))
        if getattr(sys, "frozen", False):  # installed app: the packaged engine runs itself
            cmd = [sys.executable, "--stt-worker", str(path), threads]
        else:
            cmd = [sys.executable, "-m", "backend.stt_worker", str(path), threads]
        flags = 0x08000000 if sys.platform == "win32" else 0  # CREATE_NO_WINDOW
        self._stt = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=subprocess.DEVNULL, creationflags=flags,
                                     cwd=str(Path(__file__).resolve().parent.parent) if not getattr(sys, "frozen", False) else None)
        hello = _read_message(self._stt.stdout)  # waits until the model is loaded
        if not hello.get("ready"):
            self._stop_stt()
            raise RuntimeError("The voice engine could not start.")
        return self._stt

    def _stop_stt(self) -> None:
        """Call with _stt_lock held (or at exit)."""
        w, self._stt = self._stt, None
        if w is None:
            return
        try:
            w.stdin.close()  # the worker stops by itself
            w.wait(timeout=3)
        except Exception:
            w.kill()

    # --- documents ---------------------------------------------------------
    def doc_path(self, doc_id: str, suffix: str | None = None) -> Path:
        """Where a document's file is kept: <id>.pdf, <id>.docx, <id>.txt or <id>.md."""
        if suffix:
            return self.docs_dir / f"{doc_id}{suffix.lower()}"
        for ext in SUPPORTED:
            path = self.docs_dir / f"{doc_id}{ext}"
            if path.exists():
                return path
        return self.docs_dir / f"{doc_id}.pdf"

    def pdf_path(self, doc_id: str) -> Path:
        return self.doc_path(doc_id, ".pdf")

    def npy_path(self, doc_id: str) -> Path:
        return self.index_dir / f"{doc_id}.npy"

    def index_document(self, doc_id: str) -> None:
        """Read, chunk and embed one PDF. Runs in a background thread; progress goes to SQLite."""
        try:
            pages, unit = read_document(self.doc_path(doc_id))
            chunks = chunk_pages(pages)
            if not chunks:
                raise ValueError("No text found. Scanned PDFs need OCR, which is not supported yet."
                                 if unit == "page" else "No text found in this file.")
            self.store.update_document(doc_id, pages=len(pages), progress=5)

            embedder = self.embedder()
            vectors = []
            for i, c in enumerate(chunks):
                vectors.append(embedder.encode([c.text])[0])
                if i % 5 == 0 or i == len(chunks) - 1:
                    self.store.update_document(doc_id, progress=5 + int(95 * (i + 1) / len(chunks)))
                if self.store.get_document(doc_id) is None:  # deleted while indexing
                    return

            np.save(self.npy_path(doc_id), np.array(vectors, dtype=np.float32))
            self.store.save_chunks(doc_id, [(c.id, c.page, c.text) for c in chunks])
            self.store.update_document(doc_id, status="indexed", progress=100, chunks=len(chunks), error=None)
        except Exception as e:  # shown to the user in the Documents screen
            if self.store.get_document(doc_id) is not None:
                self.store.update_document(doc_id, status="failed", error=str(e) or type(e).__name__)

    def delete_document(self, doc_id: str) -> int:
        chats = self.store.delete_document(doc_id)
        self._retrievers.pop(doc_id, None)
        self._links.pop(doc_id, None)
        for p in (self.doc_path(doc_id), self.npy_path(doc_id)):
            p.unlink(missing_ok=True)
        return chats

    def retriever(self, doc_id: str) -> StoredRetriever:
        if doc_id not in self._retrievers:
            doc = self.store.get_document(doc_id)
            if doc is None:
                raise KeyError("Document not found")
            if doc["status"] != "indexed":
                raise ValueError("This document is not ready yet")
            chunks = [Chunk(id=i, page=p, text=t) for i, p, t in self.store.load_chunks(doc_id)]
            matrix = np.load(self.npy_path(doc_id))
            self._retrievers[doc_id] = StoredRetriever(self.embedder(), chunks, matrix)
        return self._retrievers[doc_id]

    def links(self, doc_id: str) -> dict[int, list[Link]]:
        """Clickable links of a document, read from its saved PDF the first time
        (so documents imported before this feature get them too)."""
        if doc_id not in self._links:
            try:
                path = self.doc_path(doc_id)
                # Word and text files already carry their links in the text (readers.py).
                self._links[doc_id] = read_links(str(path)) if path.suffix == ".pdf" else {}
            except Exception:  # a damaged link layer must not stop the answer
                self._links[doc_id] = {}
        return self._links[doc_id]

    # --- questions ---------------------------------------------------------
    def ask(self, doc_id: str, question: str, k: int = config.TOP_K):
        """Yield events: sources -> token, token, ... -> done (or error)."""
        try:
            retriever = self.retriever(doc_id)
            doc = self.store.get_document(doc_id)
            doc_name = doc["name"] if doc else "your document"
            if is_small_talk(question):
                # "Hello, how are you?": a friendly reply, no search in the PDF.
                search_ms = 0.0
                yield {"type": "sources", "search_ms": 0, "sources": []}
                messages = small_talk_messages(question, doc_name)
            else:
                t = time.perf_counter()
                sources = retriever.search(question, k)
                search_ms = (time.perf_counter() - t) * 1000
                yield {"type": "sources", "search_ms": round(search_ms, 1),
                       "sources": [{"chunk": c.id, "page": c.page, "text": c.text, "score": round(s, 4)}
                                   for c, s in sources]}
                links = links_for([c.text for c, _ in sources], {c.page for c, _ in sources}, self.links(doc_id))
                messages = build_messages(question, doc_name, sources, links, unit_for(doc_name))
            with self.llm_lock:
                load_start = time.perf_counter()
                llm = self._get_llm()
                load_s = time.perf_counter() - load_start
                model = model_info(self._llm_id)["quant"]

                # Same settings and timing as sino_edge.llm.generate, but each piece is sent at once.
                start = time.perf_counter()
                first_token_at = None
                parts = []
                for event in llm.create_chat_completion(
                    messages=messages,
                    temperature=config.TEMPERATURE, max_tokens=APP_MAX_TOKENS, stream=True,
                ):
                    piece = event["choices"][0]["delta"].get("content")
                    if piece:
                        if first_token_at is None:
                            first_token_at = time.perf_counter()
                        parts.append(piece)
                        yield {"type": "token", "text": piece}
                end = time.perf_counter()
                text = "".join(parts).strip()
                tokens = len(llm.tokenize(text.encode("utf-8"), add_bos=False)) if text else 0
                text = tidy_answer(text, question, " ".join(m["content"] for m in messages[-1:]))

            gen = Generation(text=text, tokens=tokens, seconds=end - start,
                             first_token_seconds=(first_token_at or end) - start)
            yield {"type": "done", "text": text, "metrics": {
                "model": model,
                "search_ms": round(search_ms, 1),
                "model_load_s": round(load_s, 2),       # 0 unless the model was loaded for this answer
                "first_token_s": round(gen.first_token_seconds, 2),
                "total_s": round(gen.seconds, 2),
                "tokens": gen.tokens,
                "tokens_per_s": round(gen.writing_tokens_per_second, 1),  # writing speed (D-19)
            }}
        except Exception as e:
            yield {"type": "error", "message": str(e) or type(e).__name__}
