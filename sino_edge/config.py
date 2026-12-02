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

# --- Document chunking (PDF Step 11) -------------------------------------------
TEST_PDF = PROJECT_ROOT / "my_document.pdf"
CHUNK_SIZE = 500     # characters per chunk
CHUNK_OVERLAP = 100  # characters repeated from the previous chunk

# --- Embeddings and search (PDF Choice 6 / Steps 9 and 12) -------------------
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
TOP_K = 3            # number of chunks given to the LLM
SEARCH_MODE = "hybrid"    # "semantic" (MiniLM only) or "hybrid" (MiniLM + BM25), D-22
RRF_K = 60           # reciprocal rank fusion constant (standard value)
BM25_WEIGHT = 2      # keyword search counts double in the fusion (chosen on tests.csv, checked on tests_holdout.csv)

# --- Benchmark (PDF Steps 14-16) ----------------------------------------------
TESTS_FILE = PROJECT_ROOT / "tests.csv"              # 10 question,keyword pairs
RESULTS_FILE = PROJECT_ROOT / "results.csv"          # one row per model version
DETAILS_FILE = PROJECT_ROOT / "results_details.csv"  # one row per question per model
LIVE_STATS_FILE = PROJECT_ROOT / "live_stats.csv"    # dashboard questions (git-ignored)

# --- Prompt (PDF Step 13) ------------------------------------------------------
INSTRUCTION = (
    "Answer only using the context. "
    "If the answer is not in the context, say I do not know."
)

# Extra rules added after the benchmark showed incomplete or mixed-up numbers (D-22).
USE_PROMPT_RULES = False
PROMPT_RULES = (
    "Rules:\n"
    "- Copy numbers exactly as written in the context, together with their units "
    "(for example days, steps, seconds).\n"
    "- If the context gives several values, choose the one that matches every detail "
    "of the question (for example the dataset, language pair or model size).\n"
    "- Answer in one short sentence."
)
