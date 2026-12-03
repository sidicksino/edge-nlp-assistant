"""Where the desktop app keeps its files, and which model files it knows."""

import os
import sys
from pathlib import Path


def default_data_dir() -> Path:
    """Per-user folder, outside the app (so updates never delete documents)."""
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "SINO Edge"
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / "SINO Edge"
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "sino-edge"


# The models the app can use. F16 is not offered: same accuracy as 4-bit, 3x the size (D-23).
MODELS = [
    {"id": "q4", "kind": "llm", "name": "Qwen2.5-1.5B-Instruct", "quant": "Q4_K_M", "bits": "4-bit",
     "file": "qwen2.5-1.5b-instruct-q4_k_m.gguf", "size_bytes": 986048672},
    {"id": "q8", "kind": "llm", "name": "Qwen2.5-1.5B-Instruct", "quant": "Q8_0", "bits": "8-bit",
     "file": "qwen2.5-1.5b-instruct-q8_0.gguf", "size_bytes": 1646573216},
    {"id": "emb", "kind": "embedding", "name": "all-MiniLM-L6-v2", "quant": "F32", "bits": "32-bit",
     "file": "all-minilm-l6-v2-f32.gguf", "size_bytes": 90901408},
]
DEFAULT_LLM = "q4"


def model_info(model_id: str) -> dict:
    for m in MODELS:
        if m["id"] == model_id:
            return m
    raise KeyError(model_id)
