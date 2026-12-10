# SINO Edge — Command Log

Every command run so far, in order, with the result we got.
Two Python environments are used:

| Prompt shows | Environment | Used for |
|---|---|---|
| `(.venv)` in `SINO Edge/` | **App venv** (`SINO Edge/.venv`) | App, tests, benchmark |
| `(.venv)` in `SINO Edge/llama.cpp/` | **Conversion venv** (`llama.cpp/.venv`) | Only Steps 6–7 |

> Always check which folder you are in before running a command.

---

## Phase A — Prepare the computer

### Step 1 — Build tools

```bash
brew install cmake
cmake --version
```

**Result:** ✅ CMake 4.5.1

### Step 2 — Folders, Python environment, Git

```bash
cd ~/Desktop/Projects/"SINO Edge"
git init
git branch -M main
git remote add origin https://github.com/sidicksino/edge-nlp-assistant.git
mkdir -p original-model models
python3.12 -m venv .venv
source .venv/bin/activate
python --version
```

**Result:** ✅ Python 3.12.16, repo pushed to GitHub

### Step 3 — Python packages (app venv)

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

**Result:** ✅ llama-cpp-python 0.3.38, sentence-transformers 6.3.0, torch 2.15.0, pypdf 7.2.0, streamlit 1.68.0, pandas 3.1.2, numpy 2.5.5, psutil 7.2.2, huggingface_hub 2.5.0

---

## Phase B — Make our own quantized models

### Step 4 — Download the ORIGINAL model (app venv)

```bash
hf download Qwen/Qwen2.5-1.5B-Instruct --local-dir original-model
ls -lh original-model && du -sh original-model
```

**Result:** ✅ `model.safetensors` 3.09 GB (bfloat16) + config and tokenizer files

### Step 5 — Build llama.cpp (inside the project, git-ignored)

```bash
cd ~/Desktop/Projects/"SINO Edge"
git clone --depth 1 https://github.com/ggml-org/llama.cpp
cd llama.cpp && cmake -B build
cmake --build build --config Release -j 8
```

Create the conversion venv (leave the app venv first):

```bash
deactivate
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements/requirements-convert_hf_to_gguf.txt
python convert_hf_to_gguf.py --help | head -5
./build/bin/llama-quantize --help | head -5
```

**Result:** ✅ llama.cpp built (commit `18264f8`); conversion venv uses torch 2.11.0 (separate from the app's 2.15.0)

### Step 6 — Convert to FP16 GGUF (conversion venv, in `llama.cpp/`)

```bash
python convert_hf_to_gguf.py ../original-model --outtype f16 --outfile ../models/qwen2.5-1.5b-instruct-f16.gguf
```

**Result:** ✅ `qwen2.5-1.5b-instruct-f16.gguf`, 3,093,669,536 bytes

### Step 7 — Quantize to 8-bit and 4-bit (conversion venv, in `llama.cpp/`)

```bash
./build/bin/llama-quantize ../models/qwen2.5-1.5b-instruct-f16.gguf ../models/qwen2.5-1.5b-instruct-q8_0.gguf Q8_0
./build/bin/llama-quantize ../models/qwen2.5-1.5b-instruct-f16.gguf ../models/qwen2.5-1.5b-instruct-q4_k_m.gguf Q4_K_M
ls -l ../models && ls -lh ../models
deactivate
```

**Result:** ✅

| File | Bytes | Bits per weight | vs F16 |
|---|---|---|---|
| F16 | 3,093,669,536 | 16.00 | — |
| Q8_0 | 1,646,573,216 | 8.50 | 1.88× smaller |
| Q4_K_M | 986,048,672 | 5.08 | 3.14× smaller |

### Step 8 — Test the quantized LLM (app venv, project root)

```bash
cd ~/Desktop/Projects/"SINO Edge" && source .venv/bin/activate
python scripts/test_llm.py
```

**Result:** ✅ Q4_K_M on CPU loaded in 1.61 s; correct one-sentence answer; 38 tokens in 0.67 s (56.6 tokens/s)

### Step 9 — Test the embedding model (app venv, project root)

```bash
python scripts/test_embeddings.py
```

**Result:** ✅ car↔automobile 0.806 vs car↔bananas 0.041 → PASS

---

## Phase C — Document Q&A

### Step 10 — Download the test PDF (project root)

```bash
curl -L -o my_document.pdf https://arxiv.org/pdf/1706.03762
ls -lh my_document.pdf && mdls -name kMDItemNumberOfPages my_document.pdf
```

**Result:** ✅ *Attention Is All You Need*, 2.1 MB, 15 pages (git-ignored)

### Step 11 — Read and chunk the PDF (app venv, project root)

```bash
python scripts/test_chunking.py
```

**Result:** ✅ 15 pages, 39,597 characters → 99 chunks; overlap check PASS

### Step 12 — Embed the chunks and search (app venv, project root)

```bash
python scripts/test_search.py
```

**Result:** ✅ 99 chunks embedded in 2.15 s; top chunk (score 0.692, page 5) contains "h = 8 parallel attention layers, or heads"

### Step 13 — The LLM writes the answer (app venv, project root)

```bash
python scripts/test_rag.py
python scripts/test_rag.py "What optimizer was used to train the Transformer?"
```

**Result:** ✅ "8 heads" answered correctly; World Cup question → "I do not know" (correct). ⚠️ Optimizer question → "I do not know" because search ranked the Adam chunk #17 (no invented answer)

---

## Phase D — Measure

### Step 14 — 10 test questions

`tests.csv`: 10 question,keyword pairs from the paper.

**Result:** ✅ 10 pairs, every keyword verified in the PDF

### Step 15 — Benchmark the 4-bit model (app venv, project root)

```bash
python scripts/benchmark.py Q4_K_M
```

**Result:** ✅ first row in `results.csv`: accuracy 60%, retrieval 80%, load 1.73 s, 12.05 tokens/s (writing 70.75), first token 1.32 s. Memory figure (2,015 MB) inflated by memory-mapping, to be re-measured

### Step 16 — Benchmark all three versions (app venv, project root)

```bash
rm results.csv results_details.csv
python scripts/benchmark.py Q4_K_M
python scripts/benchmark.py Q8_0
python scripts/benchmark.py F16
cat results.csv
```

**Result:** ✅

| Model | Size | Load | LLM memory | Writing speed | Tokens/s | Accuracy | Retrieval |
|---|---|---|---|---|---|---|---|
| F16 | 3.09 GB | 1.26 s | 2,916 MB | 30.6 | 11.5 | 70% | 80% |
| Q8_0 | 1.65 GB | 2.20 s | 2,039 MB | 51.9 | 13.8 | 80% | 80% |
| Q4_K_M | 0.99 GB | 1.33 s | 1,353 MB | 70.3 | 12.2 | 60% | 80% |

### Step 17 — Streamlit dashboard (app venv, project root)

```bash
streamlit run app.py            # opens http://localhost:8501
```

**Result:** ✅ tested in a browser before hand-over: 3 tabs work (Chat, Compare models, Live stats). Sample PDF → 15 pages, 99 chunks; correct answers ("8 heads", "d_model 512"); "I do not know" for the World Cup question; uploaded test PDF answered correctly; no errors in the log

### Step 18 — Offline test (app venv, project root)

```bash
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 streamlit run app.py
```

Then Wi-Fi off → upload a PDF → ask a question → record the screen (Cmd+Shift+5).

**Result:** ✅ checked before hand-over with offline flags: full Q&A with all internet blocked made 0 connection attempts and answered correctly; dashboard answered "dropout 0.1" correctly, all browser requests stayed on localhost. User's run with Wi-Fi off: "8 parallel attention layers, or heads" (correct), 1.46 s; 25 s screen video saved locally

## Extra — Better answers (D-22, between Steps 18 and 19)

### Compare search setups without the LLM (app venv, project root)

```bash
python scripts/eval_retrieval.py tests.csv
python scripts/eval_retrieval.py tests_holdout.csv
```

**Result:** ✅ answer chunk in the top 3: MiniLM 80% → hybrid 100% (tests.csv), 80% → 90% (held-out)

### Before/after benchmark on both question sets

```bash
python scripts/benchmark.py Q4_K_M --tests tests_holdout.csv --out experiments.csv --search hybrid --rules off --label hybrid+rules_off
```

(run for each model × setup × question file; all rows in `experiments.csv`)

**Result:** ✅ hybrid search: 100% accuracy on tests.csv and 90% on held-out for all 3 models (was 60–80% / 80%). Prompt rules: no gain → off

### New official results (hybrid search)

```bash
python scripts/benchmark.py Q4_K_M
python scripts/benchmark.py Q8_0
python scripts/benchmark.py F16
```

**Result:** ✅ all three models 100% accuracy, 100% search top-3. Old results kept in `results_v1_semantic.csv`

---

# Desktop app (extension, see docs/DESKTOP_PLAN.md)

## Desktop Phase 1 — Inspection and embedding test

No commands for you. Claude converted MiniLM to GGUF in a scratch folder and compared it with the PyTorch version.

**Result:** ✅ identical embeddings (cosine 1.0000 on 99 chunks), identical search (100% / 90%); indexing 1.8 s for the 15-page PDF, 3 ms per question, ~220 MB. Plan written in `docs/DESKTOP_PLAN.md`, decision D-23

## Desktop Phase 2 — Tauri foundation

### Install Rust (project root)

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env" && rustc --version && cargo --version
```

**Result:** ✅ rustc 1.100.1, cargo 1.100.1

### Create the Tauri + React + TypeScript app

```bash
cd ~/Desktop/Projects/"SINO Edge" && npm create tauri-app@latest desktop -- --template react-ts --manager npm --identifier com.sinoedge.desktop --yes
cd ~/Desktop/Projects/"SINO Edge"/desktop && npm install
```

**Result:** ✅ `desktop/` created (create-tauri-app 4.7.5), 27 packages, 0 vulnerabilities. Claude renamed it to SINO Edge, set the window (1320×840, min 1024×680, macOS overlay title bar) and compiled the Rust shell (`cargo build`, 50 s, no errors)

### Tailwind, icons, fonts, shadcn/ui (inside `desktop/`)

```bash
npm install -D tailwindcss @tailwindcss/vite @types/node
npm install lucide-react @fontsource-variable/inter @fontsource-variable/jetbrains-mono
npx shadcn@latest init -d
npx shadcn@latest add button card badge input textarea progress switch select tooltip dropdown-menu dialog scroll-area separator tabs sonner skeleton chart -y
```

**Result:** ✅ Tailwind v4 found, shadcn 4.23.1 initialised, 17 UI components added, 0 vulnerabilities. (The `fsevents` install-script warning is harmless: it is a macOS file-watching helper.)

### Check: build and open the app window (inside `desktop/`)

```bash
npm run build
npm run tauri dev
```

**Result:** ✅ after one fix by Claude: an unused import in `scroll-area.tsx` failed the strict type check. (shadcn 4.23.1 imports `cn` from its own small `cn` package; that is correct. The components were pointed at `@/lib/utils`, which re-exports the same function.) Frontend builds in 0.15 s; `tauri dev` opens the **SINO Edge** window (Vite 8 on port 1420, Rust shell `target/debug/sino-edge`). Still the template page; Phase 3 replaces it

## Desktop Phase 3: interface with sample data (2026-12-03)

Nothing new to install. Claude wrote the screens, ran them, and tested them:

```bash
cd desktop
npm run dev      # opens http://localhost:1420 (the same page the app window shows)
npm run build    # type check + production build
npm run tauri dev  # the real window
```

**Result:** ✅ 6 screens (Home, AI Workspace, Documents, Models, Performance, Settings), dark and light themes, ⌘1–5 / ⌘, / ⌘N shortcuts. Tested with clicks:
- Home: a question opens the Workspace and the answer streams in word by word
- Workspace: sources with page numbers, copy (with toast), timings
- Documents: import, indexing progress, filters, search, delete (with toast)
- Models: download progress, storage bar updates, switch model (with toast)
- Performance: memory and CPU charts update every second
- Settings: theme switch, light mode checked on Home, Settings and Performance

0 console errors; `npm run build` passes (0.27 s). All data is **sample data**, marked "Sample data" on each screen; Phases 4–7 connect the real AI.

## Desktop Phases 4–5: local AI backend, started and stopped by the app (2026-12-03)

### Cargo not found in an old terminal

`npm run tauri dev` said `failed to run 'cargo metadata'`: that terminal was opened before Rust was installed. Fix once per old terminal (new terminals load it from `~/.zshenv`):

```bash
source "$HOME/.cargo/env"
```

### MiniLM search model as GGUF (made by Claude during Phase 1, now kept in `models/`)

```bash
cd llama.cpp
SNAP=$(ls -d ~/.cache/huggingface/hub/models--sentence-transformers--all-MiniLM-L6-v2/snapshots/*/)
HF_HUB_OFFLINE=1 .venv/bin/python convert_hf_to_gguf.py "$SNAP" --outtype f32 --outfile ../models/all-minilm-l6-v2-f32.gguf
```

**Result:** ✅ `models/all-minilm-l6-v2-f32.gguf`, 91 MB (git-ignored, like the Qwen files).

### Install FastAPI (into the project `.venv`)

```bash
.venv/bin/python -m pip install fastapi==0.165.0
```

**Result:** ✅ fastapi 0.165.0 (+ opentelemetry-api). uvicorn 0.55.0 and python-multipart 0.0.34 were already installed; all three pinned in `requirements.txt`.
Note: the first `pip install fastapi` went into `llama.cpp/.venv` because that venv was still active (both show `(.venv)`). Harmless; switch back with `deactivate && source .venv/bin/activate`.

### Tests (run by Claude)

```bash
.venv/bin/python scripts/test_api.py
```

**Result:** ✅ All 21 checks passed: ready line in 0.8 s; requests without/with wrong token refused (401); health; `.txt` refused; PDF imported and indexed in 2.9 s (15 pages, 99 chunks, live progress); answer streams (sources → pieces → done) with pages 8, 10, 7: "The optimizer used to train the Transformer was Adam." (Q4_K_M and Q8_0); model switch; stats; delete removes the PDF and its index; closing stdin stops the backend (exit code 0).

Also checked:
- Benchmark questions through the new backend: **10/10** (tests.csv) and **9/10** (tests_holdout.csv), the same as the course pipeline. PyTorch is never loaded.
- Security: the app's origin is allowed (CORS), a random website is refused, the computer's network address cannot connect (127.0.0.1 only).
- Streamlit still starts (HTTP 200) after the install and the small `retrieval.py` change.

### The app starts and stops the backend

```bash
cd desktop
npm run tauri dev
```

**Result:** ✅ the app starts `python -m backend` as its own child process, listening on 127.0.0.1 (random port), 82 MB while idle (the models load on the first question). Force-killing the app (`kill -9`, like a crash): the backend stopped by itself 1 s later, no process left.

## Desktop Phases 6–7: real AI in the screens, document library, model manager (2026-12-03)

Nothing new to install. Clean quit checked first: after ⌘Q in `npm run tauri dev`, `pgrep -fl "backend --port"` finds nothing ✅.

### Backend tests (run by Claude)

```bash
.venv/bin/python scripts/test_api.py
```

**Result:** ✅ All 39 checks passed. The test now starts from an **empty** data folder (like a first launch) and downloads the models from a local web server that serves our own `models/` folder (nothing from the internet):
- first launch says "not ready"; MiniLM (91 MB) and Q4_K_M (986 MB) download with progress; a second click does not start a second download; cancelling Q8_0 removes the partial file
- answers are saved as chats (title, document, preview); a follow-up question goes into the same chat ("3.5 days")
- **stopping an answer halfway, then asking again at once works (1.4 s)**; the stopped answer is kept with "…" in the right order
- you cannot switch to a model that is not downloaded, delete the model in use, or delete the search model
- deleting a document also deletes its chats and files

### Bug found and fixed while testing the screens

Stopping an answer (Stop button, or leaving mid-answer) left the model **locked**: every later question waited forever, until the app restarted. Cause: the web server pauses an abandoned answer without ever closing it, and it still held the model lock. Fix (`backend/api.py`): the answer is generated in its own worker thread; when the app stops listening, the worker stops after the current word and always frees the model. A test now covers it.

Also fixed: React's development mode runs effects twice, which sent a question from Home twice. Each Home question now has an id and is asked once.

### Screens tested in the browser against the real backend (fresh data folder)

**Result:** ✅
- First launch: "AI model needed" → Models → Download (instant in development: a hard link to the project's `models/` files, no extra space; your project files are never deleted, checked with `ls -la models/` after deleting Q8_0 in the app)
- Documents: drop a PDF → live indexing progress → "Ready" toast
- Home question → AI Workspace: answer "The optimizer used to train the Transformer was Adam.", sources p. 7, 8, 10, timings; follow-up "3.5 days"; Stop mid-answer, then "d_model is 512" 2 s later
- Reload → open the chat from the sidebar: all messages, sources and timings come back
- Q8_0: download → use → "8 parallel attention layers, or heads" (timings show Q8_0) → back to Q4_K_M → delete with confirmation
- Settings: real model switch, passages per answer, offline mode (pauses downloads), real folder paths, engine status
- Delete the document: its 2 chats are deleted too; empty states guide to the next step
- `npm run build` and `cargo build` pass. Performance screen keeps sample data until Phase 9.

### Try it in the real window

```bash
cd desktop
npm run tauri dev
```

First time: open **Models** and click Download for the search model and the 4-bit model (instant), then import a PDF in **Documents**.

---

## Desktop Phases 8–9: offline test, live performance monitor, tuning (2026-12-03)

### What changed

- **`backend/netguard.py` (new):** watches every name lookup and connection the backend tries (Python audit hooks). Anything that is not this computer is counted; with `--block-internet` it is refused before a byte leaves the computer. Shown in Settings as "Data sent to the internet".
- **`backend/api.py`:** `GET /stats` (memory, CPU, threads, model loaded, model load time, internet count), `GET /answers` (timings of recent answers), `GET/PUT /settings` (load the model at start).
- **Tuning (`backend/__main__.py`, `backend/engine.py`):**
  - the model and MiniLM load in the background when the app opens, so the first question does not wait (first question: model load 0 s instead of ~2 s). Can be turned off in Settings to save ~1.4 GB of memory.
  - CPU threads = physical cores, at most 8 (this Mac: 8 of 10 cores).
- **Performance screen:** real data only, from the AI engine every second: memory and CPU charts (last 60 s), model load, average first word, writing speed, search time, a table of the last 10 answers.
- **Settings:** "Load the model at start" switch; the internet counter is real.
- Sample data removed (`desktop/src/data/sample.ts` deleted).

### Offline test (run by Claude)

```bash
.venv/bin/python scripts/test_offline.py
```

**Result:** ✅ All 15 checks passed.
- Full flow with the internet **blocked**: get models, import + index the PDF (15 pages, 99 passages), **10/10** benchmark questions correct (first word 1.19–2.20 s), reopen the chat, delete.
- **0 internet attempts**; watched from outside the process (covers llama.cpp's C++ code too): only connections to 127.0.0.1.
- Control: a download from huggingface.co is blocked at the name lookup and counted, so the counter really works.
- The built interface loads nothing from the internet (14 files, 10 bundled fonts). Web addresses that only appear as text inside libraries (react.dev, base-ui.com…) are never requested.

### Interface tested in the browser (run by Claude)

Backend started with `--block-internet`, two questions asked:
- Performance: memory 1.57–1.65 GB, CPU 0% at rest, **~95% while writing an answer**, model load 1.30 s, first word 1.16 s, 64.9 tok/s, search 34 ms; recent answers table filled.
- Settings: "Load the model at start" off/on saved (`{"preload":false}` → `{"preload":true}`); "Data sent to the internet: None · 0 connections".
- Network log of the page: **every request went to localhost / 127.0.0.1**. No console errors.

### Other checks (run by Claude)

```bash
.venv/bin/python scripts/test_api.py
cd desktop && npm run build
cd desktop/src-tauri && cargo build --offline
```

**Result:** ✅ 39/39 API checks; interface build and Rust build pass.

### Your test: the real window with Wi-Fi off

```bash
cd desktop
npm run tauri dev
```

Turn Wi-Fi off, then: ask a question, open Performance (charts move), open Settings ("Data sent to the internet: None · 0 connections").

---

## Desktop Phases 10–11 (part 1): packaging and distribution prepared (2026-12-03)

**Decision (Sidick):** landing page on **Vercel** with "Download for Mac" / "Download for Windows" buttons that download the installer directly; models on **Hugging Face**. Installers are stored on GitHub Releases (Vercel does not host files this large); the buttons link straight to them.

### What was added

- **Models from Hugging Face, checked:** `backend/paths.py` has `MODEL_SOURCE` (`https://huggingface.co/sidicksino/sino-edge-models/resolve/main`) and the sha256 of each model. After a download the app checks the file ("Checking the file…") and refuses a damaged one.
- **Update check:** `GET /update` + Settings → "Check for updates" (asks GitHub for the newest version only when clicked; counted in "Data sent to the internet").
- **Packaged AI engine:** `packaging/sino-backend.spec` (PyInstaller, no PyTorch), `packaging/build_backend.py` (build + test), `packaging/requirements-desktop.txt`.
- **Installed app starts the packaged engine** from inside the app (`desktop/src-tauri/src/lib.rs`), errors go to `backend.log`. `desktop/src-tauri/tauri.bundle.conf.json` adds the engine to the installer; `npm run package` builds it.
- **App icon:** made from the SINO Edge logo (`desktop/app-icon.svg` → `npx tauri icon app-icon.svg`), replacing Tauri's default icon.
- **Windows + Mac builds:** `.github/workflows/release.yml` (GitHub Actions). `packaging/check_version.py` checks the version is the same in 4 files and the tag.
- **Landing page:** `site/` (HTML + CSS + small script, font bundled, no tracking). Detects Mac or Windows, shows the newest version and installer size, first-launch help for unsigned apps, requirements, FAQ.
- **Model card:** `packaging/huggingface/README.md` (files, sha256, results, how they were made, licenses).

### Commands run and results (run by Claude)

```bash
shasum -a 256 models/qwen2.5-1.5b-instruct-q4_k_m.gguf models/qwen2.5-1.5b-instruct-q8_0.gguf models/all-minilm-l6-v2-f32.gguf
.venv/bin/python scripts/test_api.py                 # ✅ 40/40 (new: damaged download refused)
.venv/bin/python packaging/check_version.py          # ✅ 0.1.0 everywhere
cd desktop && npx tauri icon app-icon.svg            # ✅ icons generated (mobile ones removed)
cd desktop && npx tauri build --bundles app          # ✅ release build of the shell: 4.4 MB app (engine not included yet)
cd desktop && npm run build                          # ✅
```

Landing page checked in the browser (desktop and tablet widths): buttons link to the installers, the Mac/Windows help tabs work, no errors (the only 404 is the version lookup: no release exists yet).

### Waiting for

1. PyInstaller in the project venv (Sidick), then Claude builds and tests the packaged engine and the DMG.
2. Model upload to Hugging Face, Vercel deploy and the first release (Sidick, commands in the hand-over).

---

## Desktop Phase 10 (part 2): packaged engine and macOS installer built and tested (2026-12-03)

Sidick installed PyInstaller: `.venv/bin/python -m pip install pyinstaller==6.22.3`.

### Packaged AI engine (run by Claude)

```bash
.venv/bin/python packaging/build_backend.py
```

| Build | Size | First start | Next starts |
|---|---|---|---|
| first try | 368 MB | 25.8 s | — |
| after excluding unused libraries | **107 MB** (81 MB on disk) | 9.8 s (one-time macOS scan of new files) | **0.4 s** |

First try was too big: PyInstaller picked up `pyarrow` (122 MB), `PIL`, Hugging Face libraries… that are installed on this Mac for Streamlit but never used by the engine (checked: they are not imported at runtime; PIL is optional in pypdf, for images only). Added them to `excludes` in `packaging/sino-backend.spec`.

Smoke test ✅ (both builds): starts and prints the ready line, `/health` answers, MiniLM downloaded with checksum verified, the PDF is indexed with llama.cpp inside the package (99 passages), stops when stdin closes (exit code 0).

### macOS installer (run by Claude)

```bash
cd desktop && npm run package -- --bundles dmg
```

**Result:** ✅ `SINO Edge_0.1.0_aarch64.dmg`, **43 MB** (app 107 MB installed), ad-hoc signed (`codesign --verify --deep --strict` passes), not notarized (no Apple account, as planned).

### Installed app tests

- **Sidick's copy in /Applications** (checked from outside, Claude): app running, packaged engine started from `SINO Edge.app/Contents/Resources/sino-backend`, listening on `127.0.0.1` only, error log empty, 1.5 GB memory = model already loaded in the background.
- **Fresh first launch** (Claude, copy from the DMG with an empty user folder): engine ready in 1.3 s, empty data folder created (`documents`, `index`, `models`, `sino.db`). After the app was killed, the app **and** its engine were gone.
- Still to test: model download from Hugging Face (after upload), Windows installer (after the GitHub Actions build), download through the website (Gatekeeper / SmartScreen steps).

---

## Desktop Phase 11 (part 2): models on Hugging Face (2026-12-03)

Sidick uploaded the model card and the 3 models:

```bash
.venv/bin/hf auth login
for f in packaging/huggingface/README.md models/qwen2.5-1.5b-instruct-q4_k_m.gguf models/qwen2.5-1.5b-instruct-q8_0.gguf models/all-minilm-l6-v2-f32.gguf; do .venv/bin/hf upload sidicksino/sino-edge-models "$f" "$(basename "$f")" || break; done
```

Result: https://huggingface.co/sidicksino/sino-edge-models (4 commits).

### Download test from Hugging Face (run by Claude, packaged engine, empty data folder)

**Result:** ✅
- MiniLM: 91 MB in 19 s (4.8 MB/s), checksum OK
- Q4_K_M: 986 MB in 170 s (5.8 MB/s), checksum OK
- the 8 connections (huggingface.co + its download servers) were counted, as Settings shows them

### Check before making the repository public (Claude)

`git ls-files` and the full history: no secrets or tokens (scan for Hugging Face, GitHub, OpenAI and AWS key patterns), no PDF, no model files. Only code, docs and the result CSVs.

---

## Landing page redesign with real app screenshots (2026-12-03)

Sidick asked for a more beautiful landing page with screenshots of the desktop app.

### Screenshots (run by Claude)

- A backend with a fresh data folder + the interface (`npx vite --port 1421`), filled with real content: models, the PDF (shown as "Attention Is All You Need.pdf"), real conversations.
- One answer was **wrong** (BLEU 41.0 for English-to-German; the paper says 28.4, 41.0 is English-to-French). That chat was deleted and is not on the website.
- `desktop/src/App.tsx`, `desktop/src/lib/theme.tsx`: development-only address options `?page=…`, `?chat=…`, `?theme=…` to open a screen directly (ignored in the installed app).
- Captured with headless Google Chrome at 2x (2880 x 1800): Workspace (dark + light), Home, Documents, Models, Performance (while 4 answers were being written, so the CPU chart shows real activity), Settings. Converted with `cwebp -q 80` → `site/assets/screens/*.webp` (74–175 KB each) and a social preview `site/assets/og.jpg`.

### New design (`site/index.html`, `style.css`, `main.js`)

Hero with the real Workspace screenshot (tilts flat as you scroll) and live badges · "Built on" strip · measured numbers (count up) · **interactive tour** of the 6 screens (auto-plays, click to choose) · feature tiles with zoomed parts of the screenshots (sources, CPU chart, light mode), offline card, model sizes, hybrid-search result · privacy section with a diagram · 3 steps · download cards (visitor's system highlighted) with first-launch help · FAQ.
Still no tracking, no outside fonts or scripts (only the GitHub API for the version number). Mac (Apple) and Windows buttons link to `releases/latest/download/…`.

**Checked (Claude):** full-page captures at 1440 px and 390 px (phone), tour tabs, OS detection, download links, no console errors (the only 404 is the version lookup: no release yet). Preview of the whole page: `docs/landing-page-preview.jpg`.

---

## Landing page: light mode (default) + dark mode switch (2026-12-03)

Sidick deployed the site: **https://sino-edge.vercel.app/** (the same address the app's "Check for updates" already uses, `backend/paths.py` `WEBSITE`, so the app needs no change). Request: add a light mode and make it the default.

### What changed (Claude)

- **Light-mode screenshots** of the 6 screens, same real content as the dark set (all 5 answers checked correct, e.g. "3.5 days", "Adam", "8 heads"), captured the same way (headless Chrome over the DevTools protocol, 2x, Performance captured while 4 answers were written) → `site/assets/screens/*-light.webp`.
- **Theme:** `site/style.css` colors are now variables: light by default, dark under `[data-theme="dark"]`. `site/theme.js` (loaded in the page head) applies the saved choice before the page is drawn, so there is no flash. A sun/moon button in the menu bar switches and remembers the choice (`localStorage`).
- Screenshots follow the theme (light screenshots on the light page, dark on the dark page); the "Dark mode too / Light mode too" tile always shows the **other** theme.

### Checked (Claude)

Full-page captures: light at 1440 px and 390 px (phone), dark via the switch. Found and fixed: in dark mode the performance tile kept the light picture (a lazy-loaded image off screen did not reload); that image now loads at once. Previews: `docs/landing-page-preview.jpg` (light) and `docs/landing-page-preview-dark.jpg`.

---

## Desktop app: light mode is now the default (2026-12-03)

Sidick: "Yes, light too" (the app should open in light mode, like the website).

### What changed (Claude)

- `desktop/index.html` (theme applied before the first paint) and `desktop/src/lib/theme.tsx`: default **light** instead of dark. Settings hint: "Light is the default".
- The theme is now saved **only when the user picks one** in Settings, under a new name `sino-edge-theme-choice`. Before, the app saved "dark" at every launch, so it could not tell a real choice from the old default; installed copies would have stayed dark. The old key is removed when a theme is picked.

### Checked in the browser (Claude)

| Case | Result |
|---|---|
| Old install with `sino-edge-theme = dark` saved | opens **light** ✅, nothing saved at launch ✅ |
| Pick Dark in Settings | dark ✅, saved as `dark` ✅, old key removed ✅ |
| Restart after picking Dark | still dark (pre-paint script uses the choice) ✅ |
| Pick Light again | light ✅ |

`npm run build` ✅.

## Portfolio: SINO Edge entry prepared

```bash
magick site/assets/screens/workspace-light.webp -resize 1200x -gravity north -crop 1200x673+0+0 +repage -quality 85 docs/portfolio/sino-edge-cover.webp
```

Result: `docs/portfolio/sino-edge-cover.webp`, 1200 × 673 (same size as the other portfolio covers), 57 KB.
The entry text (EN/FR) is in `docs/portfolio/portfolio-entry.md`. Projects are added through the
portfolio dashboard (`/admin`), which saves to the API and rebuilds the site on Publish.

## Release v0.1.0: Windows published, macOS job fixed

Result of the first run: the Windows installer built in 18 min and was published
(`SINO-Edge-Windows-x64-setup.exe`, 28.7 MB). The macOS job was cancelled after 1 s:
GitHub said "The configuration 'macos-14-arm64-us-default' is not supported" (the macos-14 machine was retired).
Fix: `.github/workflows/release.yml` now uses `macos-15` (still Apple Silicon). The YAML still parses.

## Portfolio: SINO Edge written into SidickPortfolio

- `public/images/projects/sino-edge.webp`: the cover image
- `src/data/projects.local.json`: the SINO Edge entry (EN/FR)
- `src/data/projectData.js`: adds local projects to the API list; one that also exists in the dashboard (same English title) is skipped

```bash
npx eslint src/data/projectData.js   # no errors
npx vite build --outDir <scratchpad>  # built in 255 ms
```

Checked in the browser: the SINO Edge card appears in Featured Work and the image loads (1200 px).

## Release v0.1.0: both installers published

After moving the tag (`git tag -f v0.1.0 && git push -f origin v0.1.0`), both jobs passed (macOS on macos-15 in 8 min 47 s).
Checked through the public GitHub API:

| File | Size |
|---|---|
| SINO-Edge-macOS-arm64.dmg | 43.1 MB |
| SINO-Edge-Windows-x64-setup.exe | 28.7 MB |

The landing page links (`releases/latest/download/<file>`) both answer 200.
Warning only: GitHub now runs the Node 20 actions on Node 24; nothing failed.

## Windows test passed (Sidick's PC)

Sidick installed `SINO-Edge-Windows-x64-setup.exe` from the landing page: the app runs and answers offline.

## Smarter answers: new prompt, PDF links, formatted output (v0.1.1)

Problems reported from the Windows test:
- off-topic questions got a flat "I do not know";
- a CV's "Portfolio" link was never given (the address is in the PDF's link layer, not in its text);
- answers were plain text.

Changes:
- `backend/links.py` reads the PDF's clickable links (web, email, phone) and the words under each one.
  The links of the found passages go to the model. They are read from the saved PDF, so documents imported earlier get them too.
- `backend/prompt.py` is the app's own prompt: a short system message, three small example turns,
  then passages + links + question. It asks for Markdown and an answer in the question's language.
  If the document has no answer, the reply says so, says what the document covers, and suggests a question.
  `tidy_answer` drops a suggestion that just repeats the user's question.
  Answers can be up to 512 tokens (was 200). The benchmark keeps `sino_edge.rag`'s prompt, so `results.csv` is unchanged.
- `desktop/src/components/app/Markdown.tsx` renders lists, numbered steps, bold, italic, code and headings.
  Links and emails are clickable and open in the browser or mail app. No new package, and never raw HTML.
- Version 0.1.1 in the four files and the two lock files.

```bash
.venv/bin/python scripts/test_answers.py      # test CV with links (made with Chrome) + course PDF, 4-bit model
```

Result: 12/12 checks OK, for example:

| Question | Answer (4-bit model) |
|---|---|
| Give me her portfolio | Her portfolio is available at **https://amina-portfolio.example.com**. |
| What projects has she built? | a "- " list with both projects in bold |
| What is her salary expectation? | I could not find that in "Amina CV". This part of the document is about **Amina's education**. You could ask, for example: *What is Amina's education background?* |
| Quelles langues parle-t-elle ? | Elle parle français, anglais et arabe … (in French) |
| Who won the 2022 World Cup? (paper) | I could not find that in "my_document". This part of the document is about … |

```bash
.venv/bin/python scripts/test_api.py           # All 40 checks passed
.venv/bin/python packaging/build_backend.py    # 107 MB, smoke test passed (99 passages indexed)
npx tsc --noEmit && npx vite build             # OK
```

Checked in the app UI (backend on the new code): clickable links, numbered list with bold names, no console errors.

## Greetings and small talk (v0.1.1)

Test of 11 greetings on the test CV and the course PDF, before the fix:
- "Hey, how are you?" and "Who are you?" on the CV: the model played the author ("I'm Amina, a data science student…");
- "Bonjour" and "Bye!" on the paper: "I could not find that in my_document…";
- "Bonjour": answered in English.

Fix in `backend/prompt.py`:
- `is_small_talk()` recognizes a message that is only a greeting, thanks, goodbye, "how are you", "who are you" or "what can you do" (English and French).
  29/29 test phrases are sorted right. "Hi, what is her GitHub?" is still a real question and still searches the PDF.
- Small talk gets its own short prompt, with no passages and no search. It has three examples that use the real document's name.
- The main prompt adds: "You are not the author of the document… answer about them in the third person."

After the fix, all 22 greetings get a friendly reply in the right language with the right document name, for example:
- "Hey, how are you?" -> I'm doing great, thanks for asking! What would you like to know about "Amina CV"?
- "Salut, ça va ?" -> Salut, je vais bien, merci ! Que puis-je faire pour vous concernant "Amina CV" ?
- "Who are you?" -> I'm **SINO Edge**, a friendly assistant that reads "Amina CV" with you, offline on your computer…

```bash
.venv/bin/python scripts/test_answers.py   # 18/18 OK (7 greeting checks added)
.venv/bin/python scripts/test_api.py       # All 40 checks passed
```

## App: no more "this Mac" notes for everyone (v0.1.1)

The app showed our test laptop's numbers as if they were the user's ("Our benchmark on this Mac", "8 threads"), which is wrong on a Windows PC.
- Home: "Model memory" is the real memory on this computer once the model is loaded, with the real thread count;
  "Writing speed" is the average of the user's last answers ("Measured after your first answer" before that).
- Models: the footnote now says the values are typical, and that the Performance screen has this computer's numbers.
- Performance: the note no longer says "on this Mac".

```bash
npx tsc --noEmit   # OK
```

## Landing page: three animated hero options (canvas)

https://claude.ai/artifact/AZH2EwEKqTZo5T3bucmmCF has 1 Prism streaks (dark), 2 Aurora glass (light), 3 Edge core (dark). They use SINO Edge's colors and real app values; Sidick picks one.

## Word and text files (v0.1.2)

The app now imports PDF, Word (.docx) and text (.txt, .md) files. Images (OCR) are for later.
- `backend/readers.py` (new) reads .docx with Python's own zip + XML modules, so the installer gets no new package:
  - links keep their address, for example "Portfolio (https://...)";
  - Word field links are read too;
  - a two-cell table row becomes "French: fluent.".
- Text files are read as UTF-8, Windows (cp1252), Latin-1 or UTF-16.
- Word and text files have no pages, so their text is cut into "parts" of about 1,800 characters at paragraph ends. Answers cite "part 2" instead of "p. 2".
- Old .doc files are refused with a hint (File > Save As > .docx). Other types are refused with the list of accepted ones.
- App wording now covers all three kinds of file: Library, Home, the composer, and the sources panel ("part 1").

```bash
.venv/bin/python scripts/test_documents.py   # All checks passed (21: links, field link, table, accents, cp1252, long .md, damaged file, accepted/refused names)
.venv/bin/python scripts/test_api.py         # All 44 checks passed (.png and .doc refused; .txt imported, answered, deleted)
.venv/bin/python scripts/test_answers.py     # 24/24 OK, including a Word CV (portfolio + demo links, "She speaks French and English.") and a Markdown handbook
```

The answer filter also drops a sentence that mentions the prompt's made-up example ("bakery") when the document never does.

## App: asks the user's name once

On first launch a welcome card asks "What should we call you?". Skip is fine.
- Home says "Good morning / afternoon / evening, <name>." depending on the hour.
- The sidebar shows the name and its first letter.
- Settings > Profile > "Your name" changes it.
- The name stays on the computer with the other settings.

Checked in the UI:
- "  Amina  " became "Good morning, Amina.";
- after a reload, the app did not ask again;
- after a change in Settings, the sidebar updated right away.

`npx tsc --noEmit`: OK.

## Landing page: Aurora glass hero (option 2)

Built in `site/` from the chosen canvas design, keeping the light default and the dark theme:
- floating glass nav bar;
- amber, cyan and violet blobs that drift on their own paths;
- a dot grid behind the title;
- the second title line shines from ink to the brand colors;
- text rises in on load, the app window rises in and then untilts on scroll;
- floating facts bob;
- monospace fine line.

Motion stops with "reduce motion", and there are no inline styles or scripts, so the CSP is unchanged. The lead now says "PDFs, Word files and notes".

Checked in the browser at desktop width in light and dark, and on a phone (375 px):
- no sideways scroll;
- no console errors;
- the brand fits on one line.

## Version 0.1.2

v0.1.1 was already tagged, so this release is 0.1.2. The version was changed in `backend/__init__.py`, `package.json`, `tauri.conf.json` and `Cargo.toml`, and in the app's own entry of the two lock files. `test_api.py` 44/44 after the change.

## README rewritten for GitHub

The old README still said "no code or models have been built yet". It now shows the finished project:
- centered header with the icon, badges and download links;
- the main screenshot, which switches light or dark with the reader's GitHub theme (`<picture>`);
- a feature table;
- a 2×2 gallery of Home, Library, Models and Performance;
- a Mermaid diagram of the RAG pipeline;
- the benchmark from `results.csv` (Q4_K_M: 3× smaller than F16, 58% less memory, 2.2× faster, 10/10 correct);
- install notes for the unsigned installers;
- run-from-source steps for the dashboard and the desktop app;
- the project tree, the test table, the docs and the licenses.

All 21 local image and file links were checked to exist and none of them is git-ignored.

## Docs brought up to date, final report and demo script

- `docs/PROGRESS.md` now gives the real status: Steps 1–19 done, Steps 20–22 (cloud) left, plus a table for the desktop app. The 2026-12-02 check is kept as a record.
- `docs/SETUP.md`:
  - Part 1 is marked as run and verified.
  - Part 2 (cloud) now installs CPU-only PyTorch and downloads our 4-bit model from Hugging Face. The link was checked: HTTP 200, 986,048,672 bytes, the same as the local file.
  - New Part 3 covers the desktop app.
- `docs/FINAL_REPORT.md` (new) follows the guide's sections: purpose, functionality, method, results, deployment, limits and future work. Its cloud section waits for Step 22.
- `docs/DEMO_SCRIPT.md` (new) has the backup video shot list (Wi-Fi off and visible, a PDF uploaded), the 8-minute talk with lines to say, teacher questions and a checklist for the day.
- Screenshots for the report were taken from the real dashboard:
  - `docs/images/dashboard-chat.jpg`: Q4_K_M on the sample PDF answered "8 parallel attention layers, or heads" in 1.68 s (first word 1.49 s), with page 5 as the first source;
  - `docs/images/dashboard-compare.jpg`: 3.1× smaller, 2.4× less memory, 2.2× faster, 100% accuracy.
- `.claude/launch.json` gained a "dashboard" entry. It doesn't start from the preview tool because of macOS folder permissions, so the dashboard was started from the shell.

## PowerPoint presentation

`presentation/build_deck.js` (pptxgenjs) builds `presentation/SINO_Edge_Presentation.pptx`:
- 12 slides in SINO Edge colors, with speaker notes in the course guide's 8-minute order;
- native, editable PowerPoint charts from `results.csv` and `experiments.csv`;
- screenshots of our own desktop app, not Streamlit.

```bash
cd presentation && npm install && node build_deck.js    # Sidick ran npm install; the build wrote the .pptx
.venv/bin/python <pptx skill>/scripts/office/validate.py presentation/SINO_Edge_Presentation.pptx   # All validations PASSED
```

LibreOffice is not installed (the `soffice` link points to a missing app), and PowerPoint can't save a PDF from a script because of macOS sandboxing. So every slide was checked in PowerPoint itself. Fixes after the first look:
- slide 5: footnote moved clear of the charts;
- slide 10: plain font for the address tags;
- slide 11: shorter cards.

Report and demo now use the desktop app instead of the Streamlit dashboard:
- `docs/FINAL_REPORT.md` figures: Workspace, Models and Performance screens, and the two chart slides (`docs/images/benchmark-charts.jpg`, `docs/images/hybrid-search-chart.jpg`). The Streamlit screenshots were removed.
- `docs/DEMO_SCRIPT.md`: the backup video is recorded in the desktop app, and the numbers are shown on slide 5.

## Fix: app stuck on "Starting AI engine…" (v0.1.2 installed)

Seen on the installed v0.1.2: the sidebar kept saying "Starting AI engine…" and Models was empty, though the engine was running and listening on 127.0.0.1. Restarting did not help.

```bash
./sino-backend --port 0 --watch-stdin --data-dir <tmp>                     # no models: SINO_BACKEND_READY after ~1 s
./sino-backend --port 0 --watch-stdin --data-dir <tmp> --models-dir <real>  # models installed: nothing printed in 75 s
```

Cause: with models installed, the engine loads them in the background at start (warm-up). While llama.cpp loads a model with `verbose=False`, it points stdout and stderr at /dev/null. The ready line was printed during that moment, so it was thrown away and the app waited forever.

Fixes:
- `backend/__main__.py`: the ready line goes through a private copy of stdout (`os.dup`), which llama.cpp's redirect does not touch.
- `desktop/src/lib/backend.ts`: the window listens first, then asks the shell, and asks again every 0.5 s while "starting" (covers a missed event).

```bash
.venv/bin/python -m backend --data-dir <tmp> --models-dir <real>   # fixed: ready line at once; old code: nothing in 40 s
.venv/bin/python scripts/test_api.py                               # All 44 checks passed
cd desktop && npx tsc --noEmit                                    # OK
```

Ships as v0.1.3. No workaround on v0.1.2 except turning off model preloading in Settings, which the stuck app can't reach.

## Version 0.1.3

Version set to 0.1.3 in `backend/__init__.py`, `desktop/package.json`, `desktop/package-lock.json`, `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml` and `desktop/src-tauri/Cargo.lock` (sino-edge entry).

```bash
.venv/bin/python scripts/test_api.py                        # All 44 checks passed
cd desktop && npx tsc --noEmit                             # OK
cd desktop/src-tauri && cargo build --release --locked --offline   # builds, lock file matches
git tag v0.1.3 && git push origin v0.1.3                   # Sidick: GitHub builds the installers
```

## Model links in README and report

- `README.md`: new section "Models and where they come from" (in Contents): original Hugging Face models, our files with direct download links, sizes, and where the app keeps them.
- `docs/FINAL_REPORT.md` §4.1: "Where the models come from" with the same table; references 1–3 now have links, and reference 8 is our model repo.

```bash
curl -s -o /dev/null -w "%{http_code}" https://huggingface.co/<repo>        # 200 for Qwen, MiniLM and sidicksino/sino-edge-models
curl -sI -o /dev/null -w "%{http_code}" <repo>/resolve/main/<file>.gguf    # 302 (redirect to the download) for all 3 files
```

## Voice questions (speech to text), 2026-12-09, not released yet

Browser speech recognition (as in the translator project) sends the voice to Google/Apple, and transformers Whisper needs PyTorch (D-23). So: whisper.cpp through pywhispercpp, fully offline.

```bash
.venv/bin/python -m pip install pywhispercpp==1.5.1                       # Sidick
curl -L -o models/ggml-base.en-q5_1.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin   # Sidick, 57 MB
```

- `backend/paths.py`: model `stt` (Whisper base.en Q5_1, sha256, file starts with "lmgg", not "GGUF").
- `backend/stt_worker.py`: Whisper in its own process (llama.cpp and whisper.cpp each ship a `ggml` library; on Windows both are `ggml.dll`). Started on the first voice question or when recording starts (`POST /transcribe/warm`), restarted if it dies, stops with the engine.
- `backend/api.py`: `POST /transcribe` (WAV, any rate, mono/stereo → 16 kHz), 60 s limit, token required.
- `desktop/src/lib/voice.ts` + `Composer.tsx`: 🎤 button, timer and level, Esc cancels, text goes into the box (not sent automatically). `Models.tsx`: Whisper card with download/delete.
- `desktop/src-tauri/Info.plist`: macOS microphone permission text.
- Packaging: `pywhispercpp==1.5.1` in `requirements-desktop.txt`; spec collects its libraries, keeps `tqdm`; `sino-backend --stt-worker` / `--stt-check`.

```bash
.venv/bin/python scripts/test_api.py           # All 52 checks passed (8 new voice checks; spoken question -> text in 0.23 s)
.venv/bin/python packaging/build_backend.py    # 114 MB; whisper.cpp loads; packaged worker answers a voice question
cd desktop && npx tsc --noEmit                 # OK
```
Window preview: recording → WAV → local engine → "How long did it take to train the big model?" in the box.

### Live text while speaking (2026-12-09)

Sidick asked to see the words appear while talking. While recording, the window sends the audio so far to `/transcribe` about once a second (one request at a time) and shows the result in the box (grey, read-only while listening); on stop, the whole recording is read once more for the final text. Esc puts back what was typed before. The voice helper now also starts with the app (warm-up) when the voice model is installed, so the first recording shows live text too (cold start was ~10 s).

```bash
.venv/bin/python scripts/test_api.py    # All 52 checks passed
cd desktop && npx tsc --noEmit          # OK
```
Window preview, 7.5 s spoken question: text at 1.7 s "What Optimizer was used?", then every ~1 s longer, final 0.31 s after stop: "What optimizer was used to train the transformer, and how many days did it take to train the big model on 8 GPUs?"

### Question box grows with its text (2026-12-09)

`Composer.tsx`: the box grows one line at a time as you type or speak, up to about 10 lines (280 px), then scrolls; while listening it keeps the newest words in view. Checked in the window: 232 chars → 92 px, 464 → 160 px, 696 → 209 px, 928 → 280 px (scrolls); emptied → back to 92 px. `tsc` OK.

### Simpler recording look (2026-12-09)

`Composer.tsx`: removed the "0:03 · Listening…" label. While recording there is only the red stop button, with a soft ring that follows the voice; the time shows in its tooltip. Live text in the box is unchanged. `tsc` OK.

## Version 0.2.0: voice questions (2026-12-09)

Sidick decided to release voice before the presentation. Voice model uploaded to Hugging Face (commit 0ae91ad; size 59,721,011 and sha256 match). Version 0.2.0 in `backend/__init__.py`, `desktop/package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`. README: voice in "Why SINO Edge" and Whisper in the model table.

```bash
.venv/bin/python scripts/test_api.py                          # All 52 checks passed
cd desktop && npx tsc --noEmit                               # OK
.venv/bin/python packaging/build_backend.py                  # 114 MB, version 0.2.0, voice works in the package
cd desktop/src-tauri && cargo build --release --locked --offline   # OK
```
Fresh install, packaged engine, real Hugging Face: voice model downloaded and checked in 16 s, spoken question → text in 0.23 s.
Not tested here: Windows (the GitHub build runs the voice check on Windows; if whisper.cpp does not load there, the build fails and nothing is published).

## Website: "How it works" page for the presentation (2026-12-10)

The lecturer said there is no time for the PowerPoint: students show their work. So the important explanations from the slides now live on the website, at **https://sino-edge.vercel.app/how-it-works**, written to be read aloud while scrolling.

- `site/how-it-works.html` (new), 6 chapters: 1 the problem (cloud AI vs SINO Edge, goal); 2 quantization (16 → 8 → 4 bits, the 3 llama.cpp steps, sizes 3.09 / 1.65 / 0.99 GB); 3 RAG pipeline (6 steps), why RAG, hybrid search (MiniLM + BM25, reciprocal rank fusion, keywords count double); 4 results (size 3.1×, memory 2.4×, speed 2.2×, 10/10 accuracy; meaning-only 70/80/60% → hybrid 100%, held-out 80 → 90%); 5 the app (architecture: window → local engine on 127.0.0.1 → Qwen / MiniLM + BM25 / Whisper; features incl. voice v0.2.0; screenshot; live demo steps); 6 limits and next steps. Numbers are the same as the slides (`results.csv`).
- `site/style.css`: styles for the page (charts are HTML bars; no inline styles, so the site's Content-Security-Policy still holds).
- `site/main.js`: sets the chart bar sizes; the screenshot tour code now skips pages that have no tour.
- `site/index.html`: "How it works" in the menu, under the download buttons and in the footer.

**Checked (Claude):** local preview at 1440 × 900, light and dark: every chapter, charts animate in when scrolled to, no console errors; home page tour still works.

## Version 0.2.1: PowerPoint (.pptx) files (2026-12-10)

Sidick tried to import a .pptx in the desktop app and it was refused. Now accepted.

- `backend/readers.py`: `.pptx` read with Python's own zip + XML modules (no new package): one text per slide in show order, hidden slides skipped; titles, text boxes, tables (`a | b`), **chart numbers as words** ("Chart: Writing speed (tokens/s). F16: 31.2, … Q4_K_M: 69.6.") and the **speaker notes**. Answers cite "slide 3". Old `.ppt` gets a "Save As .pptx" message.
- Window (`format.ts`, `Library.tsx`, `Composer.tsx`, `data.tsx`): accepts .pptx, shows "10 slides" and "slide 5" for sources. README and website mention PowerPoint.
- Version 0.2.1 in the same 6 files as 0.2.0.
- `.gitignore`: Office lock files `~$*`.

```bash
.venv/bin/python scripts/test_documents.py   # All checks passed (30; 8 new for .pptx)
.venv/bin/python scripts/test_api.py         # All 55 checks passed (3 new: imports the project's own slides, 10 slides; "How many tokens per second does the 4-bit model write?" → "69.6 tokens/s", cites slides 5, 5, 3)
cd desktop && npx tsc --noEmit               # OK
cd desktop/src-tauri && cargo build --release --locked --offline   # OK, sino-edge v0.2.1
```
Note: the slides' own speaker notes contain "who won the 2022 World Cup", so with this deck that question is treated as on-topic; use another off-topic question in a demo with the deck.
Not checked here: the new labels in the running window (type-checked only), Windows (stdlib only, the release build's smoke test runs there).

## Version 0.2.2: microphone in the installed Mac app (2026-12-10)

Sidick: in the installed app (v0.2.1) the microphone did nothing, and SINO Edge was missing from System Settings → Privacy & Security → Microphone.

**Cause:** Tauri signs the Mac app with the hardened runtime (`codesign -dv` showed `flags=0x10002(adhoc,runtime)`) and no entitlements. With the hardened runtime, macOS silently refuses the microphone unless the app has the `com.apple.security.device.audio-input` entitlement, so it never asked. In `tauri dev` it worked because the permission belonged to the terminal (Visual Studio Code).

**Fix:** `desktop/src-tauri/Entitlements.plist` with `com.apple.security.device.audio-input`, used through `bundle.macOS.entitlements` in `tauri.bundle.conf.json`. Version 0.2.2 in the same 6 files.

```bash
cd desktop && npm run package        # SINO Edge_0.2.1_aarch64.dmg built (before the version bump)
codesign -dv --entitlements - ".../bundle/macos/SINO Edge.app"   # runtime + [Key] com.apple.security.device.audio-input
codesign --verify --deep --strict ".../SINO Edge.app"            # OK
cd desktop/src-tauri && cargo build --release --locked --offline  # OK, v0.2.2
```
Not checked by Claude: the macOS permission prompt itself (needs a click by Sidick). Windows is not affected (no such permission system for desktop apps).
