"""Build the packaged AI engine and test it before Tauri bundles it.

    .venv/bin/python packaging/build_backend.py

1. PyInstaller turns backend/ + sino_edge/ into desktop/src-tauri/backend/sino-backend/
   (a folder with the sino-backend program and the libraries it needs, no Python required).
2. Smoke test of the built program, like the app will run it: start it on an empty
   data folder, wait for the ready line, check /health, get the search model from the
   project's models/ folder, index a page of the PDF, and stop it by closing stdin.
"""

import io
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "desktop" / "src-tauri" / "backend"
EXE = OUT / "sino-backend" / ("sino-backend.exe" if sys.platform == "win32" else "sino-backend")


def build() -> None:
    shutil.rmtree(OUT, ignore_errors=True)
    subprocess.run([sys.executable, "-m", "PyInstaller", str(ROOT / "packaging" / "sino-backend.spec"),
                    "--noconfirm", "--clean", "--log-level", "WARN",
                    "--distpath", str(OUT), "--workpath", str(ROOT / "build" / "pyinstaller")],
                   check=True, cwd=ROOT)
    size = sum(f.stat().st_size for f in EXE.parent.rglob("*") if f.is_file())
    print(f"built {EXE.relative_to(ROOT)}  ({size / 1e6:.0f} MB)")


def smoke_test(models: Path | None) -> None:
    out = subprocess.run([str(EXE), "--stt-check"], capture_output=True, text=True, timeout=60)
    assert "STT_OK" in out.stdout, f"whisper.cpp does not load: {out.stderr[-500:]}"
    print("PASS  voice engine (whisper.cpp) loads inside the package")
    with tempfile.TemporaryDirectory() as data:
        t = time.perf_counter()
        args = [str(EXE), "--port", "0", "--watch-stdin", "--data-dir", data]
        if models:
            args += ["--model-source", models.as_uri()]
        p = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        line = p.stdout.readline()
        assert line.startswith("SINO_BACKEND_READY "), f"no ready line: {line!r}"
        info = json.loads(line.split(" ", 1)[1])
        print(f"PASS  starts and announces itself ({time.perf_counter() - t:.1f} s)")
        base, auth = f"http://127.0.0.1:{info['port']}", {"Authorization": f"Bearer {info['token']}"}

        def call(method, path):
            req = urllib.request.Request(base + path, method=method, headers=auth)
            return json.load(urllib.request.urlopen(req, timeout=30))

        health = call("GET", "/health")
        print(f"PASS  /health answers (version {health['version']})")
        if models:
            call("POST", "/models/emb/download")
            while (m := next(x for x in call("GET", "/models") if x["id"] == "emb"))["download"]:
                time.sleep(0.1)
            assert m["installed"], m["download_error"]
            print("PASS  search model downloaded and checksum verified")
            pdf = ROOT / "my_document.pdf"
            boundary = uuid.uuid4().hex
            body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{pdf.name}\"\r\n"
                    "Content-Type: application/pdf\r\n\r\n").encode() + pdf.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
            req = urllib.request.Request(base + "/documents", data=body, method="POST",
                                         headers={**auth, "Content-Type": f"multipart/form-data; boundary={boundary}"})
            doc = json.load(urllib.request.urlopen(req, timeout=30))
            while doc["status"] == "indexing":
                time.sleep(0.2)
                doc = call("GET", f"/documents/{doc['id']}")
            assert doc["status"] == "indexed", doc["error"]
            print(f"PASS  PDF read and indexed with llama.cpp inside the package ({doc['chunks']} passages)")
            if (models / "ggml-base.en-q5_1.bin").exists():
                call("POST", "/models/stt/download")
                while (m := next(x for x in call("GET", "/models") if x["id"] == "stt"))["download"]:
                    time.sleep(0.1)
                assert m["installed"], m["download_error"]
                wav = io.BytesIO()
                with wave.open(wav, "wb") as w:  # 1 s of a quiet tone: no words expected
                    w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
                    w.writeframes(b"".join(struct.pack("<h", int(300 * math.sin(i / 8))) for i in range(16000)))
                body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"q.wav\"\r\n"
                        "Content-Type: audio/wav\r\n\r\n").encode() + wav.getvalue() + f"\r\n--{boundary}--\r\n".encode()
                req = urllib.request.Request(base + "/transcribe", data=body, method="POST",
                                             headers={**auth, "Content-Type": f"multipart/form-data; boundary={boundary}"})
                res = json.load(urllib.request.urlopen(req, timeout=120))
                print(f"PASS  voice question turned into text by the packaged worker ({res['seconds']} s)")
        p.stdin.close()
        p.wait(timeout=10)
        print(f"PASS  stops when the app closes (exit code {p.returncode})")


if __name__ == "__main__":
    if "--test-only" not in sys.argv:
        build()
    local = ROOT / "models"
    smoke_test(local if (local / "all-minilm-l6-v2-f32.gguf").exists() else None)
