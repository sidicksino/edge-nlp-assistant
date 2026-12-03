"""Start the backend:  .venv/bin/python -m backend [--port 0] [--watch-stdin]

When it is ready it prints ONE line that the desktop app reads:
    SINO_BACKEND_READY {"port": 51234, "token": "..."}
The token is new at every launch and only travels through this private pipe.
"""

import argparse
import json
import os
import secrets
import socket
import sys
import threading
import time
from pathlib import Path

import uvicorn

from backend.netguard import NetGuard

from backend.api import create_app
from backend.engine import Engine
from backend.paths import default_data_dir
from backend.store import Store


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m backend")
    parser.add_argument("--port", type=int, default=0, help="0 = any free port (default)")
    parser.add_argument("--data-dir", type=Path, default=default_data_dir())
    parser.add_argument("--models-dir", type=Path, default=None, help="default: <data-dir>/models")
    parser.add_argument("--model-source", default=None,
                        help="where models are downloaded from: https://... or file:///folder")
    parser.add_argument("--token", default=os.environ.get("SINO_TOKEN") or secrets.token_urlsafe(32))
    parser.add_argument("--block-internet", action="store_true",
                        help="refuse every connection that leaves this computer (offline test)")
    parser.add_argument("--watch-stdin", action="store_true",
                        help="exit when stdin closes (the app closed or crashed)")
    args = parser.parse_args()
    # A private copy of stdout for the ready line. While llama.cpp loads a model it points
    # stdout and stderr at /dev/null (verbose=False). The model warm-up below runs at the
    # same moment, so a plain print() of the ready line could be thrown away and the app
    # would wait forever on "Starting AI engine...". A duplicated descriptor is not affected.
    ready_out = os.fdopen(os.dup(sys.stdout.fileno()), "w", buffering=1)
    guard = NetGuard(block=args.block_internet).install()  # first, before anything can connect

    # Tuning (Phase 9): our benchmark used 8 threads on the M1 Pro's 8 performance cores.
    # On a computer with fewer cores, more threads than cores only slows llama.cpp down.
    import psutil
    from sino_edge import config
    config.N_THREADS = max(1, min(config.N_THREADS, psutil.cpu_count(logical=False) or 4))

    data_dir: Path = args.data_dir
    models_dir: Path = args.models_dir or data_dir / "models"
    data_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)

    engine = Engine(Store(data_dir / "sino.db"), data_dir, models_dir, args.model_source)
    app = create_app(engine, args.token, guard)
    engine.warm_up()  # load the models in the background: the first question is answered faster

    # Bind the socket ourselves: port 0 lets the OS pick a free port, so no conflicts.
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", args.port))  # this computer only, never the network
    port = sock.getsockname()[1]

    server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))

    def announce():
        while not server.started:
            time.sleep(0.02)
        ready_out.write("SINO_BACKEND_READY " + json.dumps({"port": port, "token": args.token}) + "\n")
        ready_out.flush()

    threading.Thread(target=announce, daemon=True).start()

    if args.watch_stdin:
        def watch():
            sys.stdin.read()          # returns only when the app closes the pipe (or dies)
            server.should_exit = True  # stop cleanly
            time.sleep(5)
            os._exit(0)                # still busy (e.g. mid-answer): stop anyway

        threading.Thread(target=watch, daemon=True).start()

    server.run(sockets=[sock])


if __name__ == "__main__":
    main()
