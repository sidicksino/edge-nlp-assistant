"""Test the desktop backend the way the app uses it (Desktop Phases 4-5).

    .venv/bin/python scripts/test_api.py

Starts `python -m backend --watch-stdin` with a temporary data folder, reads the
ready line, then checks: token required, health, import PDF + indexing,
list documents, streamed answer with sources, model switch, stats, delete,
and finally that closing stdin (= the app closing) stops the backend.
Uses only the Python standard library to talk to it, like any outside client.
"""

import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / "my_document.pdf"
QUESTION, KEYWORD = "What optimizer was used to train the Transformer?", "adam"

passed = 0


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


def multipart(filename: str, data: bytes):
    boundary = uuid.uuid4().hex
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
            f"Content-Type: application/pdf\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
    return body, {"Content-Type": f"multipart/form-data; boundary={boundary}"}


with tempfile.TemporaryDirectory() as data_dir:
    start = time.perf_counter()
    proc = subprocess.Popen(
        [sys.executable, "-m", "backend", "--port", "0", "--watch-stdin",
         "--data-dir", data_dir, "--models-dir", str(ROOT / "models")],
        cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
    )
    line = proc.stdout.readline().strip()
    check("backend prints its ready line", line.startswith("SINO_BACKEND_READY "), f"{time.perf_counter() - start:.1f} s")
    info = json.loads(line.split(" ", 1)[1])
    BASE, TOKEN = f"http://127.0.0.1:{info['port']}", info["token"]

    check("request without token is refused", request("GET", "/health").status == 401)
    check("request with wrong token is refused", request("GET", "/health", "wrong").status == 401)

    health = json.load(request("GET", "/health", TOKEN))
    check("health: ok and models found", health["status"] == "ok" and health["ready"], str(health["models"]))

    check("a .txt file is refused", request("POST", "/documents", TOKEN, *multipart("notes.txt", b"hi")).status == 400)

    body, h = multipart(PDF.name, PDF.read_bytes())
    doc = json.load(request("POST", "/documents", TOKEN, body, h))
    check("import PDF", doc["status"] == "indexing", doc["id"])

    t = time.perf_counter()
    progress_seen = set()
    while doc["status"] == "indexing" and time.perf_counter() - t < 60:
        time.sleep(0.2)
        doc = json.load(request("GET", f"/documents/{doc['id']}", TOKEN))
        progress_seen.add(doc["progress"])
    check("indexing finishes", doc["status"] == "indexed",
          f"{time.perf_counter() - t:.1f} s, {doc['pages']} pages, {doc['chunks']} chunks, progress steps {len(progress_seen)}")

    docs = json.load(request("GET", "/documents", TOKEN))
    check("list documents", len(docs) == 1 and docs[0]["id"] == doc["id"])

    check("asking before a document exists gives 404",
          request("POST", "/ask", TOKEN, {"doc_id": "nope", "question": "hi"}).status == 404)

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
    check("answer streams: sources, then tokens, then done",
          types[0] == "sources" and types[-1] == "done" and types.count("token") > 3, f"{types.count('token')} pieces")
    check("sources have page numbers", all(s["page"] >= 1 for s in events[0]["sources"]),
          "pages " + ", ".join(str(s["page"]) for s in events[0]["sources"]))
    check("answer is correct", KEYWORD in done["text"].lower(), done["text"])
    check("first piece arrives before the end", first_token_at is not None and first_token_at < time.perf_counter() - t)
    print("      metrics:", done["metrics"])

    models = json.load(request("GET", "/models", TOKEN))
    check("models listed", {m["id"] for m in models} == {"q4", "q8", "emb"},
          ", ".join(f"{m['id']}{'*' if m['active'] else ''}" for m in models))
    if next(m for m in models if m["id"] == "q8")["installed"]:
        models = json.load(request("PUT", "/models/active", TOKEN, {"id": "q8"}))
        check("switch to 8-bit model", next(m for m in models if m["active"])["id"] == "q8")
        done = [json.loads(r) for r in request("POST", "/ask", TOKEN, {"doc_id": doc["id"], "question": QUESTION})][-1]
        check("8-bit answer is correct", KEYWORD in done["text"].lower(), f"{done['text']} | {done['metrics']['model']}")
        request("PUT", "/models/active", TOKEN, {"id": "q4"})

    stats = json.load(request("GET", "/stats", TOKEN))
    check("stats", stats["memory_mb"] > 100, f"{stats['memory_mb']} MB, CPU {stats['cpu_percent']}%")

    check("delete document", request("DELETE", f"/documents/{doc['id']}", TOKEN).status == 204)
    check("document is gone", json.load(request("GET", "/documents", TOKEN)) == [])
    check("its files are gone", not any(Path(data_dir, "documents").iterdir()) and not any(Path(data_dir, "index").iterdir()))

    proc.stdin.close()  # what happens when the app closes or crashes
    try:
        proc.wait(timeout=8)
        check("backend stops when the app closes", True, f"exit code {proc.returncode}")
    except subprocess.TimeoutExpired:
        proc.kill()
        check("backend stops when the app closes", False)

print(f"\nAll {passed} checks passed.")
