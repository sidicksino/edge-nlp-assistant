"""Shared settings for SINO Edge.

Every value here comes from the assignment PDF or from docs/DECISIONS.md,
so the app, the tests and the benchmark all use the same numbers.
"""

from pathlib import Path

# --- Folders --------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = PROJECT_ROOT / "models"

# --- Our three GGUF files (made in PDF Steps 6-7) ----------------------------
MODEL_FILES = {
    "F16": MODELS_DIR / "qwen2.5-1.5b-instruct-f16.gguf",
    "Q8_0": MODELS_DIR / "qwen2.5-1.5b-instruct-q8_0.gguf",
    "Q4_K_M": MODELS_DIR / "qwen2.5-1.5b-instruct-q4_k_m.gguf",
}
DEFAULT_MODEL = MODEL_FILES["Q4_K_M"]

# --- LLM runtime (PDF Step 8) --------------------------------------------------
N_CTX = 2048        # context window
N_THREADS = 8       # M1 Pro performance cores; same for every run (DECISIONS D-07)
N_GPU_LAYERS = 0    # CPU only, like a real edge device

# --- Generation (PDF Step 13) --------------------------------------------------
TEMPERATURE = 0.1
MAX_TOKENS = 200

# --- Embeddings (PDF Choice 6 / Step 9) --------------------------------------
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
