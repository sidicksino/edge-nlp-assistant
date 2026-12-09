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
     "file": "qwen2.5-1.5b-instruct-q4_k_m.gguf", "size_bytes": 986048672,
     "sha256": "eff36561b08b75dd008200d72235c70d61d999f615d7654ab43794339ca62e12"},
    {"id": "q8", "kind": "llm", "name": "Qwen2.5-1.5B-Instruct", "quant": "Q8_0", "bits": "8-bit",
     "file": "qwen2.5-1.5b-instruct-q8_0.gguf", "size_bytes": 1646573216,
     "sha256": "9dbe507cb01f182a54d7159f99c35454a3e2d634a8d341ca0a2d1b7899df5229"},
    {"id": "emb", "kind": "embedding", "name": "all-MiniLM-L6-v2", "quant": "F32", "bits": "32-bit",
     "file": "all-minilm-l6-v2-f32.gguf", "size_bytes": 90901408,
     "sha256": "8b4455a0a3638fbaf4078c87fa3e08d3f9266ca8cc99593df6c2f4a5048e345a"},
    # Voice questions (v0.2): Whisper base.en quantized to 5 bits, run by whisper.cpp on the CPU.
    # whisper.cpp files are "ggml", not GGUF, so their first 4 bytes are "lmgg".
    {"id": "stt", "kind": "speech", "name": "Whisper base.en", "quant": "Q5_1", "bits": "5-bit",
     "file": "ggml-base.en-q5_1.bin", "size_bytes": 59721011, "magic": b"lmgg",
     "sha256": "4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f"},
]
DEFAULT_LLM = "q4"

# Where the installed app downloads the models (Hugging Face, Phase 11). The files are
# our own GGUF builds; each download is checked against the sha256 above.
MODEL_SOURCE = "https://huggingface.co/sidicksino/sino-edge-models/resolve/main"

# Landing page and the "Check for updates" button (only called when the user clicks it).
WEBSITE = "https://sino-edge.vercel.app"
RELEASES_API = "https://api.github.com/repos/sidicksino/edge-nlp-assistant/releases/latest"


def model_info(model_id: str) -> dict:
    for m in MODELS:
        if m["id"] == model_id:
            return m
    raise KeyError(model_id)
