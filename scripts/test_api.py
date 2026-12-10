"""Test the desktop backend the way the app uses it (Desktop Phases 4-7).

    .venv/bin/python scripts/test_api.py

Starts `python -m backend --watch-stdin` with an EMPTY temporary data folder (like a
first launch), and a local web server that plays the role of the model download
site (serving our own models/ folder; nothing goes to the internet). Then checks:
token, model downloads with progress / cancel, import PDF + indexing, streamed
answers saved as chats, model switch and delete rules, voice questions, storage, delete, and that
closing stdin (= the app closing) stops the backend.
Uses only the Python standard library to talk to it, like any outside client.
"""

import functools
import http.server
import json
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / "my_document.pdf"
QUESTION, KEYWORD = "What optimizer was used to train the Transformer?", "adam"
QUESTION2, KEYWORD2 = "How many days did it take to train the big model?", "3.5"

passed = 0


def silence(seconds: float, rate: int = 16000) -> bytes:
    import io, wave
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate)
        w.writeframes(bytes(2 * int(seconds * rate)))
    return buf.getvalue()


def speech_wav(text: str, folder) -> bytes | None:
    """A spoken question as 44.1 kHz WAV (the server converts it), with macOS's `say`."""
    out = Path(folder, "q.wav")
    try:
        subprocess.run(["say", "-o", str(out), "--file-format=WAVE", "--data-format=LEI16@44100", text],
                       check=True, capture_output=True, timeout=30)
        return out.read_bytes()
    except (OSError, subprocess.SubprocessError):
        return None


def check(name: str, ok: bool, detail: str = "") -> None:
    global passed
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""))
    if not ok:
        sys.exit(1)
    passed += 1


def request(method, path, token=None, body=None, headers=None):
    headers = dict(headers or {})
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if isinstance(body, dict):
        body = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{BASE}{path}", data=body, method=method, headers=headers)
    try:
        return urllib.request.urlopen(req, timeout=120)
    except urllib.error.HTTPError as e:
        return e


def get(path):
    return json.load(request("GET", path, TOKEN))


def multipart(filename: str, data: bytes):
    boundary = uuid.uuid4().hex
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
            f"Content-Type: application/pdf\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
    return body, {"Content-Type": f"multipart/form-data; boundary={boundary}"}


def ask(doc_id, question, chat_id=None):
    events = [json.loads(r) for r in request("POST", "/ask", TOKEN, {"doc_id": doc_id, "question": question, "chat_id": chat_id})]
    return events


# A local "download site": serves the project's models/ folder on 127.0.0.1.
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Site(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        pass  # a cancelled download closes the connection early: expected


site = Site(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "models")))
threading.Thread(target=site.serve_forever, daemon=True).start()
SOURCE = f"http://127.0.0.1:{site.server_address[1]}"

with tempfile.TemporaryDirectory() as data_dir:
    start = time.perf_counter()
    proc = subprocess.Popen(
        [sys.executable, "-m", "backend", "--port", "0", "--watch-stdin", "--data-dir", data_dir, "--model-source", SOURCE],
        cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
    )
    line = proc.stdout.readline().strip()
    check("backend prints its ready line", line.startswith("SINO_BACKEND_READY "), f"{time.perf_counter() - start:.1f} s")
    info = json.loads(line.split(" ", 1)[1])
    BASE, TOKEN = f"http://127.0.0.1:{info['port']}", info["token"]

    check("request without token is refused", request("GET", "/health").status == 401)
    check("request with wrong token is refused", request("GET", "/health", "wrong").status == 401)

    health = get("/health")
    check("first launch: no models yet, not ready", health["status"] == "ok" and not health["ready"], str(health["models"]))

    # --- model downloads ----------------------------------------------------
    check("unknown model download gives 404", request("POST", "/models/nope/download", TOKEN).status == 404)
    for model_id in ("emb", "q4"):
        t = time.perf_counter()
        check(f"start download {model_id}", request("POST", f"/models/{model_id}/download", TOKEN).status == 202)
        check(f"second click does not start a second {model_id} download", request("POST", f"/models/{model_id}/download", TOKEN).status == 409)
        seen = set()
        while True:
            m = next(x for x in get("/models") if x["id"] == model_id)
            if m["download"]:
                seen.add(m["download"]["done"] * 100 // max(1, m["download"]["total"]))
            if m["installed"] or m["download_error"]:
                break
            time.sleep(0.05)
        check(f"{model_id} downloaded", m["installed"] and not m["download_error"],
              f"{m['size_bytes'] / 1e6:.0f} MB in {time.perf_counter() - t:.1f} s, progress values seen: {len(seen)}")

    check("q8 download starts", request("POST", "/models/q8/download", TOKEN).status == 202)
    time.sleep(0.3)
    request("DELETE", "/models/q8/download", TOKEN)
    time.sleep(0.5)
    q8 = next(x for x in get("/models") if x["id"] == "q8")
    left = list(Path(data_dir, "models").glob("*.part"))
    check("q8 download cancelled, partial file removed", not q8["installed"] and q8["download"] is None and not left)

    health = get("/health")
    check("now ready (search model + 4-bit model)", health["ready"], str(health["models"]))

    # --- documents ------------------------------------------------------------
    check("an image file is refused", request("POST", "/documents", TOKEN, *multipart("photo.png", b"x")).status == 400)
    check("an old .doc file is refused", request("POST", "/documents", TOKEN, *multipart("old.doc", b"x")).status == 400)

    # A text file is accepted too (v0.1.2): imported, indexed, answered, then removed again.
    notes = "Meeting notes.\n\nThe project deadline is 14 March 2027.\n\nThe budget is 5,000 dollars.".encode()
    tdoc = json.load(request("POST", "/documents", TOKEN, *multipart("notes.txt", notes)))
    t = time.perf_counter()
    while tdoc["status"] == "indexing" and time.perf_counter() - t < 30:
        time.sleep(0.2)
        tdoc = get(f"/documents/{tdoc['id']}")
    check("a .txt file is imported and indexed", tdoc["status"] == "indexed", f"{tdoc['pages']} part(s), {tdoc['chunks']} chunk(s)")
    events = ask(tdoc["id"], "When is the project deadline?")
    check("a question about the .txt file is answered", "14 march" in events[-1]["text"].lower(), events[-1]["text"])
    request("DELETE", f"/documents/{tdoc['id']}", TOKEN)
    check("the .txt document and its file are removed", get("/documents") == []
          and not list(Path(data_dir, "documents").glob(f"{tdoc['id']}.*")))
    # A PowerPoint file is accepted too (v0.2.1): the project's own slides, answered with a slide number.
    deck = Path(__file__).resolve().parent.parent / "presentation" / "SINO_Edge_Presentation.pptx"
    if deck.exists():
        pdoc = json.load(request("POST", "/documents", TOKEN, *multipart(deck.name, deck.read_bytes())))
        t = time.perf_counter()
        while pdoc["status"] == "indexing" and time.perf_counter() - t < 60:
            time.sleep(0.2)
            pdoc = get(f"/documents/{pdoc['id']}")
        check("a .pptx file is imported: one part per slide", pdoc["status"] == "indexed" and pdoc["pages"] >= 5,
              f"{pdoc['pages']} slide(s), {pdoc['chunks']} chunk(s)")
        events = ask(pdoc["id"], "How many tokens per second does the 4-bit model write?")
        final = events[-1]
        check("a question about the slides is answered from a chart", "69.6" in final["text"], final["text"])
        cited = next((e["sources"] for e in events if e.get("type") == "sources"), [])
        check("the answer cites slides", bool(cited) and all(1 <= s_["page"] <= pdoc["pages"] for s_ in cited),
              "slides " + ", ".join(str(s_["page"]) for s_ in cited))
        request("DELETE", f"/documents/{pdoc['id']}", TOKEN)
    else:
        print("SKIP  .pptx import (presentation/SINO_Edge_Presentation.pptx not found)")

    body, h = multipart(PDF.name, PDF.read_bytes())
    doc = json.load(request("POST", "/documents", TOKEN, body, h))
    check("import PDF", doc["status"] == "indexing", doc["id"])

    t = time.perf_counter()
    progress_seen = set()
    while doc["status"] == "indexing" and time.perf_counter() - t < 60:
        time.sleep(0.2)
        doc = get(f"/documents/{doc['id']}")
        progress_seen.add(doc["progress"])
    check("indexing finishes", doc["status"] == "indexed",
          f"{time.perf_counter() - t:.1f} s, {doc['pages']} pages, {doc['chunks']} chunks, progress steps {len(progress_seen)}")
    check("list documents", [d["id"] for d in get("/documents")] == [doc["id"]])

    check("asking about an unknown document gives 404",
          request("POST", "/ask", TOKEN, {"doc_id": "nope", "question": "hi"}).status == 404)

    # --- questions and chats ------------------------------------------------
    t = time.perf_counter()
    res = request("POST", "/ask", TOKEN, {"doc_id": doc["id"], "question": QUESTION})
    events, first_token_at = [], None
    for raw in res:  # one JSON object per line, as it is generated
        e = json.loads(raw)
        if e["type"] == "token" and first_token_at is None:
            first_token_at = time.perf_counter() - t
        events.append(e)
    types = [e["type"] for e in events]
    done = events[-1]
    check("answer streams: chat, sources, tokens, done",
          types[:2] == ["chat", "sources"] and types[-1] == "done" and types.count("token") > 3, f"{types.count('token')} pieces")
    check("sources have page numbers", all(s["page"] >= 1 for s in events[1]["sources"]),
          "pages " + ", ".join(str(s["page"]) for s in events[1]["sources"]))
    check("answer is correct", KEYWORD in done["text"].lower(), done["text"])
    check("first piece arrives before the end", first_token_at is not None and first_token_at < time.perf_counter() - t)
    print("      metrics:", done["metrics"])
    chat_id = events[0]["chat_id"]

    events = ask(doc["id"], QUESTION2, chat_id)
    check("follow-up question in the same chat", events[0]["chat_id"] == chat_id and KEYWORD2 in events[-1]["text"],
          events[-1]["text"])

    chat = get(f"/chats/{chat_id}")
    roles = [m["role"] for m in chat["messages"]]
    check("chat saved with 4 messages, sources and timings", roles == ["user", "assistant"] * 2
          and chat["messages"][1]["sources"] and chat["messages"][1]["metrics"], chat["title"])
    chats = get("/chats")
    check("chat list shows title, document and preview", len(chats) == 1 and chats[0]["doc_name"] == PDF.name
          and KEYWORD2 in chats[0]["preview"])
    check("answers list for Performance", len(get("/answers")) == 2)

    # Stop mid-answer (the Stop button, or the window closing), then ask again at once.
    res = request("POST", "/ask", TOKEN, {"doc_id": doc["id"], "question": "Explain the Transformer architecture in detail."})
    stop_chat = None
    for raw in res:
        e = json.loads(raw)
        stop_chat = stop_chat or e.get("chat_id")
        if e["type"] == "token":
            break
    res.close()  # stop listening after the first word
    t = time.perf_counter()
    events = ask(doc["id"], QUESTION, stop_chat)
    check("after stopping an answer, the next question still works", KEYWORD in events[-1]["text"].lower(),
          f"answered in {time.perf_counter() - t:.1f} s")
    msgs = get(f"/chats/{stop_chat}")["messages"]
    stopped = [m for m in msgs if m["role"] == "assistant" and m["text"].endswith("…")]
    check("stopped answer is kept with '…', in the right order", len(stopped) == 1 and msgs[1] is stopped[0] and len(msgs) == 4,
          " / ".join(f"{m['role']}: {m['text'][:30]}" for m in msgs))

    check("chat on another document is refused",
          request("POST", "/ask", TOKEN, {"doc_id": "x", "question": "hi", "chat_id": chat_id}).status == 404)

    # --- models: switch and delete rules ------------------------------------
    check("switching to a model that is not downloaded is refused",
          request("PUT", "/models/active", TOKEN, {"id": "q8"}).status == 409)
    check("deleting the model in use is refused", request("DELETE", "/models/q4", TOKEN).status == 409)
    check("deleting the search model is refused", request("DELETE", "/models/emb", TOKEN).status == 409)

    # --- voice questions (v0.2): Whisper base.en through whisper.cpp ---------------
    def voice_upload(data: bytes):
        boundary = uuid.uuid4().hex
        body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"q.wav\"\r\n"
                "Content-Type: audio/wav\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
        return request("POST", "/transcribe", TOKEN, body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})

    spoken = speech_wav("How many days did it take to train the big model?", data_dir)
    check("voice before its model is downloaded: asks to download it", voice_upload(spoken or silence(1)).status == 409)
    check("start download stt (voice)", request("POST", "/models/stt/download", TOKEN).status == 202)
    while (m := next(x for x in get("/models") if x["id"] == "stt"))["download"]:
        time.sleep(0.05)
    check("stt downloaded (ggml file, checksum verified)", m["installed"] and not m["download_error"], m["download_error"] or "")
    check("a recording that is not a WAV is refused", voice_upload(b"not audio").status == 400)
    check("a too-short recording is refused", voice_upload(silence(0.1)).status == 400)
    res = voice_upload(silence(1.5))
    check("silence gives no words (not '[BLANK_AUDIO]')", res.status == 200 and json.load(res)["text"] == "")
    if spoken:  # macOS: a question spoken by the built-in voice
        out = json.load(voice_upload(spoken))
        check("spoken question turned into text", "train the big model" in out["text"].lower(),
              f"{out['text']!r} in {out['seconds']} s")
    check("deleting the voice model is allowed", request("DELETE", "/models/stt", TOKEN).status == 200
          and not next(x for x in get("/models") if x["id"] == "stt")["installed"])

    storage = get("/storage")
    check("storage", storage["models_bytes"] > 1e9 and storage["documents_bytes"] > 2e6 and storage["free_bytes"] > 0,
          f"models {storage['models_bytes'] / 1e9:.2f} GB, documents {storage['documents_bytes'] / 1e6:.1f} MB, "
          f"free {storage['free_bytes'] / 1e9:.0f} GB")
    stats = get("/stats")
    check("stats", stats["memory_mb"] > 100, f"{stats['memory_mb']} MB, CPU {stats['cpu_percent']}%")

    # --- delete -----------------------------------------------------------------
    res = request("DELETE", f"/documents/{doc['id']}", TOKEN)
    check("delete document (and its 2 chats)", res.status == 200 and json.load(res)["deleted_chats"] == 2)
    check("document and chat are gone", get("/documents") == [] and get("/chats") == [])
    check("its files are gone", not any(Path(data_dir, "documents").iterdir()) and not any(Path(data_dir, "index").iterdir()))

    proc.stdin.close()  # what happens when the app closes or crashes
    try:
        proc.wait(timeout=8)
        check("backend stops when the app closes", True, f"exit code {proc.returncode}")
    except subprocess.TimeoutExpired:
        proc.kill()
        check("backend stops when the app closes", False)

site.shutdown()

# --- a damaged download is refused (Phase 10: sha256 check) ----------------------
sys.path.insert(0, str(ROOT))
from backend.engine import Engine
from backend.store import Store

with tempfile.TemporaryDirectory() as tmp:
    fake = Path(tmp, "source")
    fake.mkdir()
    (fake / "qwen2.5-1.5b-instruct-q8_0.gguf").write_bytes(b"GGUF" + bytes(1000))  # looks like GGUF, wrong content
    eng = Engine(Store(Path(tmp, "sino.db")), Path(tmp), Path(tmp, "models"), fake.as_uri())
    Path(tmp, "models").mkdir()
    eng.start_download("q8")
    while not eng.downloads["q8"]["error"]:
        time.sleep(0.05)
    check("damaged download is refused (checksum)", "checksum" in eng.downloads["q8"]["error"]
          and not any(Path(tmp, "models").iterdir()), eng.downloads["q8"]["error"])

print(f"\nAll {passed} checks passed.")
