"""Voice questions: Whisper (whisper.cpp) in its own small process.

Why a separate process: llama.cpp (answers) and whisper.cpp (voice) each ship their own
copy of the ggml library. On Windows both copies are called ggml.dll, and a process can
hold only one DLL of a name, so loading both in the engine could crash it. Here they
never meet. The engine starts this worker on the first voice question and keeps it.

Protocol on stdin/stdout (binary):
    request:  4-byte length (little endian) + float32 samples (mono, 16 kHz)
    reply:    4-byte length + UTF-8 JSON {"text": "..."} or {"error": "..."}
The worker stops when stdin closes (the engine stopped or crashed).

Run:  python -m backend.stt_worker <model.bin> <threads>
      sino-backend --stt-worker <model.bin> <threads>   (installed app)
"""

import json
import os
import re
import struct
import sys


NOISE = re.compile(r"\[[^\]]*\]|\([^)]*\)|\*[^*]*\*")  # [BLANK_AUDIO], (music), *cough*


def _read_exact(f, n: int) -> bytes | None:
    data = b""
    while len(data) < n:
        block = f.read(n - len(data))
        if not block:
            return None
        data += block
    return data


def main(model_path: str, threads: int) -> None:
    # Private copies of stdin/stdout: whisper.cpp may point the real stdout at /dev/null
    # while it works (same reason as the engine's ready line, backend/__main__.py).
    inp = os.fdopen(os.dup(sys.stdin.fileno()), "rb", buffering=0)
    out = os.fdopen(os.dup(sys.stdout.fileno()), "wb", buffering=0)

    import numpy as np
    from pywhispercpp.model import Model

    model = Model(model_path, redirect_whispercpp_logs_to=None,
                  context_params={"use_gpu": False},  # CPU only, like the language model
                  n_threads=threads, language="en",
                  print_realtime=False, print_progress=False, print_timestamps=False)

    def reply(obj: dict) -> None:
        data = json.dumps(obj).encode("utf-8")
        out.write(struct.pack("<I", len(data)) + data)

    reply({"ready": True})
    while True:
        head = _read_exact(inp, 4)
        if head is None:
            return  # the engine closed the pipe
        body = _read_exact(inp, struct.unpack("<I", head)[0])
        if body is None:
            return
        try:
            audio = np.frombuffer(body, dtype="<f4").astype(np.float32)
            segments = model.transcribe(audio)
            text = " ".join(s.text.strip() for s in segments)
            text = NOISE.sub(" ", text)  # Whisper's labels for silence or music, not words
            reply({"text": " ".join(text.split())})
        except Exception as e:  # keep the worker alive for the next question
            reply({"error": str(e) or type(e).__name__})


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))
