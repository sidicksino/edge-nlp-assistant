"""Entry point of the packaged AI engine (PyInstaller). Same as `python -m backend`.

`sino-backend --stt-worker <model> <threads>` runs the voice worker instead
(backend/stt_worker.py), so the installed app needs only this one program.
"""

import sys

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--stt-check":  # build test: whisper.cpp loads
        from pywhispercpp.model import Model  # noqa: F401

        print("STT_OK", flush=True)
    elif len(sys.argv) > 1 and sys.argv[1] == "--stt-worker":
        from backend.stt_worker import main as stt_main

        stt_main(sys.argv[2], int(sys.argv[3]))
    else:
        from backend.__main__ import main

        main()
