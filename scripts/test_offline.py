"""Desktop Phase 8: prove the whole app flow works without the internet.

    .venv/bin/python scripts/test_offline.py

1. Starts the backend with --block-internet: every connection or name lookup that
   would leave this computer is refused and counted (backend/netguard.py).
2. Runs the full flow on an empty data folder: get the models (from the project's
   models/ folder, no network), import the PDF, index it, ask all 10 benchmark
   questions (tests.csv), reopen the chat, delete everything.
3. Checks: correct answers, 0 internet attempts, and, from outside the process,
   that the backend never had a connection to anything but 127.0.0.1 (this also
   covers llama.cpp's native code, which Python's hooks cannot see).
4. Control: a second backend is told to download a model from a web address. The
   attempt must be caught and blocked, which proves the counter really works.
5. Scans the built interface (desktop/dist) for internet addresses (fonts, scripts).
"""

import csv
import json
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

import psutil

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / "my_document.pdf"
passed = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global passed
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""))
    if not ok:
        sys.exit(1)
    passed += 1


class Backend:
    """Start `python -m backend` like the app does and talk to it."""

    def __init__(self, data_dir: str, source: str, block: bool = True):
        args = [sys.executable, "-m", "backend", "--port", "0", "--watch-stdin", "--data-dir", data_dir, "--model-source", source]
        if block:
            args.append("--block-internet")
        self.proc = subprocess.Popen(args, cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        info = json.loads(self.proc.stdout.readline().split(" ", 1)[1])
        self.base, self.token = f"http://127.0.0.1:{info['port']}", info["token"]
        self.remote_addresses: set[str] = set()
        self._watching = True
        threading.Thread(target=self._watch_connections, daemon=True).start()

    def _watch_connections(self):
        """Every 50 ms, list the backend's network connections from outside the process."""
        p = psutil.Process(self.proc.pid)
        while self._watching:
            try:
                for c in p.net_connections(kind="inet"):
                    if c.raddr:
                        self.remote_addresses.add(c.raddr.ip)
            except psutil.Error:
                pass
            time.sleep(0.05)

    def request(self, method, path, body=None, headers=None):
        headers = {"Authorization": f"Bearer {self.token}", **(headers or {})}
        if isinstance(body, dict):
            body = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(self.base + path, data=body, method=method, headers=headers)
        try:
            return urllib.request.urlopen(req, timeout=120)
        except urllib.error.HTTPError as e:
            return e

    def get(self, path):
        return json.load(self.request("GET", path))

    def model(self, model_id):
        return next(m for m in self.get("/models") if m["id"] == model_id)

    def stop(self):
        self._watching = False
        self.proc.stdin.close()
        self.proc.wait(timeout=10)


def multipart(path: Path):
    boundary = uuid.uuid4().hex
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{path.name}\"\r\n"
            f"Content-Type: application/pdf\r\n\r\n").encode() + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    return body, {"Content-Type": f"multipart/form-data; boundary={boundary}"}


def norm(s: str) -> str:
    return s.lower().replace(",", "")


print("== 1-3. Full flow with the internet blocked ==")
with tempfile.TemporaryDirectory() as data_dir:
    b = Backend(data_dir, f"file://{ROOT / 'models'}")
    check("backend starts with the internet blocked", b.get("/stats")["internet"]["blocking"])

    for model_id in ("emb", "q4"):
        b.request("POST", f"/models/{model_id}/download")
        while b.model(model_id)["download"]:
            time.sleep(0.05)
        check(f"get model {model_id} without the internet", b.model(model_id)["installed"])

    t = time.perf_counter()
    while not b.get("/stats")["model_loaded"] and time.perf_counter() - t < 30:
        time.sleep(0.1)
    check("model loads in the background (warm-up)", b.get("/stats")["model_loaded"], f"{time.perf_counter() - t:.1f} s")

    doc = json.load(b.request("POST", "/documents", *multipart(PDF)))
    while doc["status"] == "indexing":
        time.sleep(0.2)
        doc = b.get(f"/documents/{doc['id']}")
    check("import and index the PDF", doc["status"] == "indexed", f"{doc['pages']} pages, {doc['chunks']} passages")

    tests = list(csv.DictReader(open(ROOT / "tests.csv")))
    chat_id, correct, first = None, 0, []
    for i, row in enumerate(tests):
        events = [json.loads(r) for r in b.request("POST", "/ask", {"doc_id": doc["id"], "question": row["question"], "chat_id": chat_id})]
        chat_id = events[0]["chat_id"]
        done = events[-1]
        ok = done["type"] == "done" and norm(row["keyword"]) in norm(done["text"])
        correct += ok
        first.append(done["metrics"]["first_token_s"] if done["type"] == "done" else None)
        if i == 0:
            print(f"      first question: model_load_s = {done['metrics']['model_load_s']} (0 = already warm)")
        if not ok:
            print(f"      miss: {row['question']} -> {done.get('text', done)}")
    check("10 benchmark questions answered offline", correct == len(tests), f"{correct}/{len(tests)} correct, first word {min(first):.2f}-{max(first):.2f} s")

    chat = b.get(f"/chats/{chat_id}")
    check("chat reopened with all answers and sources", len(chat["messages"]) == 2 * len(tests) and all(m["sources"] for m in chat["messages"][1::2]))

    b.request("DELETE", f"/documents/{doc['id']}")
    check("delete document", b.get("/documents") == [])

    internet = b.get("/stats")["internet"]
    check("0 internet attempts during the whole flow", internet["attempts"] == 0, str(internet))
    others = {ip for ip in b.remote_addresses if ip not in ("127.0.0.1", "::1")}
    check("seen from outside: only connections to 127.0.0.1", not others,
          f"remote addresses seen: {sorted(b.remote_addresses) or 'none'}")
    b.stop()

print("\n== 4. Control: the blocker really catches internet use ==")
with tempfile.TemporaryDirectory() as data_dir:
    b = Backend(data_dir, "https://huggingface.co/some-user/some-repo/resolve/main")
    b.request("POST", "/models/emb/download")
    while b.model("emb")["download"]:
        time.sleep(0.05)
    m = b.model("emb")
    internet = b.get("/stats")["internet"]
    check("a download from a web address is blocked", not m["installed"] and "blocked" in (m["download_error"] or ""), m["download_error"])
    check("and it is counted", internet["attempts"] >= 1, str(internet["last"]))
    b.stop()

print("\n== 5. The interface loads nothing from the internet ==")
dist = ROOT / "desktop" / "dist"
check("interface is built", (dist / "index.html").exists(), "run npm run build in desktop/ first" if not dist.exists() else "")
# Addresses in the built files. Allowed: this computer, and XML namespace names
# (w3.org: labels inside SVG/HTML, never downloaded) and links shown as text in licences/docs.
url_re = re.compile(rb"https?://[a-zA-Z0-9.\-]+")
found = {}
for f in dist.rglob("*"):
    if f.suffix in (".js", ".css", ".html"):
        for u in set(url_re.findall(f.read_bytes())):
            found.setdefault(u.decode(), []).append(f.name)
LOCAL = ("http://localhost", "http://127.0.0.1", "http://tauri.localhost", "https://tauri.localhost")
remote = {u: fs for u, fs in found.items() if not u.startswith(LOCAL) and "w3.org" not in u}
print("      addresses found in the build:", ", ".join(sorted(found)) or "none")
# What the interface actually LOADS: url(...) and @import in CSS, src/href in HTML.
# (Comments such as Tailwind's licence line mention a website but load nothing.)
loads = []
for f in dist.rglob("*.css"):
    loads += re.findall(r"url\(\s*['\"]?([^'\")]+)", f.read_text()) + re.findall(r"@import\s+['\"]([^'\"]+)", f.read_text())
loads += re.findall(r'(?:src|href)="([^"]+)"', (dist / "index.html").read_text())
loaded = [u for u in loads if re.match(r"(https?:)?//", u)]
check("everything the interface loads comes from the app itself", not loaded,
      f"{len(loads)} files loaded, none from the internet" if not loaded else str(loaded))
fonts = list((dist / "assets").glob("*.woff2"))
check("fonts are bundled inside the app", len(fonts) > 0, f"{len(fonts)} font files")

print(f"\nAll {passed} checks passed.")
if remote:
    print("Note: addresses that appear only inside JavaScript (text in libraries, never requested):")
    for u, fs in sorted(remote.items()):
        print(f"      {u}  ({', '.join(sorted(set(fs)))})")
