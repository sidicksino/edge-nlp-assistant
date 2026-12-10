"""SINO Edge desktop backend: a thin FastAPI layer over `sino_edge/` (D-23).

Run on its own (for testing):
    .venv/bin/python -m backend --port 8765

The desktop app starts it automatically and talks to it on 127.0.0.1 only.
"""

VERSION = "0.2.1"
