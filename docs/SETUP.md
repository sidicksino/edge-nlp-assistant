# SINO Edge — Setup

> **Status:** Part 1 (Steps 1–18) was run and verified on 2026-12-02/03. The results are in [PROGRESS.md](PROGRESS.md) and the commands with their outputs are in [command_run.md](../command_run.md). Part 2 (cloud) has not been run yet. Part 3 covers the desktop app.
> Machine used: macOS, Apple M1 Pro, 32 GB RAM. Project root: `~/Desktop/Projects/SINO Edge`.

The folder name contains a **space**, so always quote it: `"SINO Edge"`.

## Part 1 — Local setup (offline-capable)

### Step 1 — Build tools

```bash
xcode-select --install          # skip if it says the tools are already installed
brew install cmake
python3.12 --version            # must be ≥ 3.10
cmake --version
```

### Step 2 — Folders, venv, Git

```bash
cd ~/Desktop/Projects/"SINO Edge"
mkdir -p original-model models
python3.12 -m venv .venv
source .venv/bin/activate       # the prompt shows (.venv)
```

Git is already set up (remote `sidicksino/edge-nlp-assistant`, branch `main`). The `.gitignore` already excludes `llama.cpp/`, `original-model/`, `models/`, `*.gguf`, `.venv/`, the assignment PDF and `.DS_Store`.

### Step 3 — Python packages

```bash
pip install --upgrade pip
pip install -r requirements.txt   # pinned versions verified on 2026-12-02 (plus FastAPI for the desktop engine)
```

### Step 4 — Original model (~3 GB)

```bash
hf download Qwen/Qwen2.5-1.5B-Instruct --local-dir original-model
ls -lh original-model           # .safetensors, config.json, tokenizer files
```

(On older `huggingface_hub` versions, the command is `huggingface-cli download …`.)

### Step 5 — llama.cpp (inside the project, git-ignored)

```bash
cd ~/Desktop/Projects/"SINO Edge"
deactivate                      # leave the app venv first
git clone --depth 1 https://github.com/ggml-org/llama.cpp
cd llama.cpp
cmake -B build
cmake --build build --config Release -j 8
python3.12 -m venv .venv && source .venv/bin/activate        # D-05 (separate venv)
pip install -r requirements/requirements-convert_hf_to_gguf.txt
python convert_hf_to_gguf.py --help
./build/bin/llama-quantize --help
```

### Steps 6–7 — Convert and quantize

```bash
# still inside "SINO Edge/llama.cpp" with its venv active
P=~/Desktop/Projects/"SINO Edge"
python convert_hf_to_gguf.py "$P/original-model" --outtype f16 \
  --outfile "$P/models/qwen2.5-1.5b-instruct-f16.gguf"
./build/bin/llama-quantize "$P/models/qwen2.5-1.5b-instruct-f16.gguf" \
  "$P/models/qwen2.5-1.5b-instruct-q8_0.gguf" Q8_0
./build/bin/llama-quantize "$P/models/qwen2.5-1.5b-instruct-f16.gguf" \
  "$P/models/qwen2.5-1.5b-instruct-q4_k_m.gguf" Q4_K_M
ls -lh "$P/models"
deactivate
```

### Steps 8–9 — Smoke tests (app venv, from the project root)

```bash
cd ~/Desktop/Projects/"SINO Edge" && source .venv/bin/activate
python scripts/test_llm.py           # Step 8: 4-bit model answers on the CPU
python scripts/test_embeddings.py    # Step 9: car/automobile > car/bananas
```

Shared settings (paths, threads, context, temperature) live in `sino_edge/config.py`.

### Steps 10–11 — Test PDF and chunking

```bash
curl -L -o my_document.pdf https://arxiv.org/pdf/1706.03762   # Step 10 (git-ignored)
python scripts/test_chunking.py                               # Step 11
```

### Steps 12–13 — Search and full Q&A

```bash
python scripts/test_search.py   # Step 12: top-3 chunks for a known question
python scripts/test_rag.py      # Step 13: answer + "I do not know" check
```

### Steps 14–16 — Test set and benchmark

`tests.csv` holds the 10 `question,keyword` pairs. Run each model **in its own command** (fair memory):

```bash
python scripts/benchmark.py Q4_K_M
python scripts/benchmark.py Q8_0
python scripts/benchmark.py F16
```

Each run appends 1 row to `results.csv` and 10 rows to `results_details.csv`.

### Extra — Answer-quality experiments (D-22)

```bash
python scripts/eval_retrieval.py tests.csv            # search only, no LLM, ~10 s
python scripts/eval_retrieval.py tests_holdout.csv
python scripts/benchmark.py Q4_K_M --tests tests_holdout.csv --out experiments.csv --search hybrid --rules off --label hybrid
```

### Step 17 — Run the dashboard

```bash
cd ~/Desktop/Projects/"SINO Edge" && source .venv/bin/activate
streamlit run app.py            # opens http://localhost:8501
```

### Step 18 — Offline mode

Run the app once with internet first (MiniLM is then cached in `~/.cache/huggingface`).

```bash
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 streamlit run app.py
```

Then turn Wi-Fi off, upload a PDF, ask a question, and record the screen (Cmd+Shift+5).
`.streamlit/config.toml` turns off Streamlit's usage statistics, so the page makes no outside requests.

## Part 2 — Cloud deployment (online, not offline)

Provider: AWS or Azure, not chosen yet. Requirements: Ubuntu, ≥ 4 GB RAM, inbound TCP **8501**, **Q4_K_M only**.

```bash
# from the Mac
ssh -i KEY.pem ubuntu@PUBLIC_IP
# on the VM
sudo apt update && sudo apt install -y python3 python3-venv python3-pip git build-essential cmake tmux
git clone https://github.com/sidicksino/edge-nlp-assistant.git && cd edge-nlp-assistant
python3 -m venv .venv && source .venv/bin/activate
# CPU-only PyTorch (the default Linux wheel pulls in GPU libraries of several GB)
pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
# our own 4-bit model, from our Hugging Face page (no scp needed)
mkdir -p models && curl -L -o models/qwen2.5-1.5b-instruct-q4_k_m.gguf \
  https://huggingface.co/sidicksino/sino-edge-models/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf
# you also need a test PDF on the VM, or upload one in the Chat tab
# on the VM, inside tmux
streamlit run app.py --server.address 0.0.0.0 --server.port 8501
```

Open `http://PUBLIC_IP:8501`, take screenshots, then **stop or delete the VM** after the demo.

If `pip` fails on a pin that has no Linux build, install that one package without its version and write the change in `command_run.md`.

## Part 3 — Desktop app (extra)

You need Node.js 20+, Rust (`rustup`) and the app venv from Part 1.

```bash
cd ~/Desktop/Projects/"SINO Edge"/desktop
npm install
npm run tauri dev               # app window + local engine, live reload
```

Build the engine and a local installer:

```bash
cd ~/Desktop/Projects/"SINO Edge"
.venv/bin/python packaging/build_backend.py
cd desktop && npm run tauri build
```

Releases: push a tag such as `v0.1.2`. GitHub Actions (`.github/workflows/release.yml`) then builds the macOS DMG and the Windows installer and attaches them to the release. Phases and decisions are in [DESKTOP_PLAN.md](DESKTOP_PLAN.md).
