# SINO Edge — Progress

> **Rule:** an item is marked done only with evidence (a file, a command output, or a screenshot).
> **Last updated:** 2026-12-03. **Deadline:** 2026-12-10.

## 1. Current status

**Steps 1–19 are done. Left: the cloud deployment (Steps 20–22) and the presentation practice.**

- Model quantized by us: F16 3.09 GB → Q8_0 1.65 GB → Q4_K_M 0.99 GB (llama.cpp).
- Course dashboard (`app.py`, Streamlit, 3 tabs) works on the laptop and offline.
- `results.csv` has the 3 rows; with hybrid search all three models score 10/10 (§2c).
- Beyond the course: a desktop app for macOS and Windows (Tauri + local FastAPI engine). It was released as v0.1.0, v0.1.1 and v0.1.2 on GitHub Releases, with a website at https://sino-edge.vercel.app. Phases are in [DESKTOP_PLAN.md](DESKTOP_PLAN.md).
- The final report is written ([FINAL_REPORT.md](FINAL_REPORT.md)), and so is the demo script ([DEMO_SCRIPT.md](DEMO_SCRIPT.md)). The cloud section of the report waits for Step 22.

§2 below is the original check from 2026-12-02, kept as a record.

## 2. Verified facts

### Project folder at the start (inspected 2026-12-02)

Before this documentation, the folder contained only:

- `Project26_Complete_Guide (1).pdf` (52 KB, 18 pages): the assignment guide
- `.DS_Store` (macOS metadata)

It was **not** a Git repository at first (Sidick initialized it later the same day, see §3). There was no `.venv`, `original-model/`, `models/`, code, `requirements.txt`, `tests.csv` or `results.csv`.

### Machine (read-only checks, 2026-12-02)

| Item | Found | Evidence |
|------|-------|----------|
| CPU | Apple M1 Pro, 10 cores (8 performance + 2 efficiency) | `sysctl` |
| RAM | 32 GB | `hw.memsize` |
| Free disk | ~182 GB | `df -h` |
| OS | macOS 27.2.1 | `sw_vers` |
| Python 3.12 | ✅ 3.12.16 (`python3.12`) | `--version` |
| Default `python3` | 3.14.7 (not used, D-04) | `--version` |
| Homebrew | ✅ `/opt/homebrew/bin/brew` | `command -v` |
| Git | ✅ | `command -v` |
| Compiler | ✅ Apple clang 21, Xcode installed | `clang --version` |
| VS Code | ✅ app installed (`code` CLI not on PATH; optional) | `/Applications` |
| **CMake** | ✅ 4.5.1 (installed by Sidick on 2026-12-02 with `brew install cmake`) | `cmake --version` output |
| llama.cpp | ❌ not cloned yet (planned: `SINO Edge/llama.cpp/`) | `ls` |
| AWS / Azure CLI | ❌ not installed (optional; web console is enough) | `command -v` |
| MiniLM in HF cache | ⚠️ `models--sentence-transformers--all-MiniLM-L6-v2` exists in `~/.cache/huggingface/hub` from earlier work | `ls` |
| Ollama models | ⚠️ `qwen2.5:3b`, `bge-m3` present. **Excluded** from the workflow | `ollama list` |

The cached MiniLM is a convenience only. **Step 9 is not done** until it is tested inside this project.

### Decisions confirmed by Sidick (2026-12-02)

- Project root is the `SINO Edge` folder (not a new `edge-nlp-assistant` subfolder).
- The test PDF will be in **English**.
- Python **3.12** for the virtual environment.
- **NumPy** search, one PDF at a time.
- llama.cpp is cloned **inside** the project (`SINO Edge/llama.cpp/`) and git-ignored, so it is never pushed. *(Changed from "next to the project".)*
- GitHub repository name: **`edge-nlp-assistant`**.
- Teacher has **confirmed** Project #26 is Sidick's.
- Cloud provider: **undecided** (AWS or Azure).

## 2b. Benchmark results (Step 16, 2026-12-02, M1 Pro CPU, 8 threads, `use_mmap=False`)

| Model | File size | Load | LLM memory | Writing speed | Tokens/s (PDF) | First token | Accuracy | Retrieval top-3 |
|---|---|---|---|---|---|---|---|---|
| F16 | 3.09 GB | 1.26 s | 2,916 MB | 30.6 tok/s | 11.5 | 1.11 s | 70% | 80% |
| Q8_0 | 1.65 GB | 2.20 s | 2,039 MB | 51.9 tok/s | 13.8 | 1.05 s | 80% | 80% |
| Q4_K_M | 0.99 GB | 1.33 s | 1,353 MB | 70.3 tok/s | 12.2 | 1.31 s | 60% | 80% |

What the numbers mean:

- **Size and memory** drop as expected: Q4_K_M uses 3.1× less disk and 2.2× less LLM memory than F16.
- **Writing speed** more than doubles from F16 to Q4_K_M (CPU generation is limited by how many bytes it reads per token).
- **Tokens/s (PDF definition) barely changes** because ~70–85% of each answer's time is reading the 3-chunk prompt (first-token time), which is compute-bound on the CPU; Q4_K_M is even slightly slower there.
- **Load time is not ordered by size**: llama.cpp rearranges ("repacks") Q8_0 and Q4_K_M weights for the ARM CPU while loading (log: `CPU_REPACK` 1,564 MiB for Q8_0); F16 is copied as-is. Files were already in the OS file cache.
- **Accuracy**: the only answer lost to 4-bit quantization is the BLEU question (Q4_K_M said 41.8 = the EN-FR score; F16 and Q8_0 said 28.4). Q8_0 beat F16 only on question 8, where it added "3.5 days" to "300,000 steps"; with 10 questions, one answer = 10 points, so 70% vs 80% is within noise. Two misses in every model come from retrieval (Adam, 2048).

The table above is the **first version** (semantic search only), kept in `results_v1_semantic.csv`.

## 2c. Answer-quality improvement (2026-12-03, D-22)

Why: 2 of the 4 Q4_K_M misses came from search (the answer chunk never reached the model), on all 3 models.

What we tried, measured on the original 10 questions (`tests.csv`, used to choose) and 10 **new** questions written before any change (`tests_holdout.csv`, used only to check). Accuracy, F16 / Q8_0 / Q4_K_M (`experiments.csv`):

| Setup | tests.csv | tests_holdout.csv | Search top-3 (both sets) |
|---|---|---|---|
| Before: MiniLM search | 70 / 80 / 60% | 80 / 80 / 80% | 80% |
| **Hybrid search (MiniLM + BM25)** ← kept | **100 / 100 / 100%** | **90 / 90 / 90%** | 95% |
| Stricter prompt rules only | 70 / 70 / 70% | 80 / 80 / 80% | 80% |
| Hybrid + prompt rules | 100 / 100 / 100% | 90 / 90 / 90% | 95% |

- **Hybrid search fixed the two search misses** (Adam: rank 17 → top 3; 2048: rank 9 → top 3). It also fixed the "3.5 days" and BLEU answers, because better chunks reached the model. The 4-bit model now matches F16 on every question.
- **Prompt rules gave no gain** and made answers terse (e.g. just "512"); with MiniLM search they even made Q8_0 pick the wrong BLEU score. **Kept off** (`USE_PROMPT_RULES = False`).
- The one remaining held-out "miss" is a correct answer: the model said "Penn Treebank"; the paper says "the Wall Street Journal (WSJ) portion of the Penn Treebank". The keyword was too narrow. Left as a miss (not changed after seeing results).
- Refusals still work: World Cup, capital of France, Apple CEO → "I do not know".
- Cost: about +0.1–0.2 s per answer; same 3 chunks, so the prompt length does not change.

New `results.csv` (hybrid search, same 10 questions):

| Model | LLM memory | Writing speed | Tokens/s (PDF) | First token | Accuracy | Search top-3 |
|---|---|---|---|---|---|---|
| F16 | 3,240 MB | 31.2 tok/s | 12.0 | 0.98 s | 100% | 100% |
| Q8_0 | 2,041 MB | 55.9 tok/s | 13.8 | 1.02 s | 100% | 100% |
| Q4_K_M | 1,350 MB | 69.6 tok/s | 10.5 | 1.53 s | 100% | 100% |

⚠️ These speed and first-token numbers were measured while the Mac was busy (load average ≈ 11, Chrome running). Q4_K_M's first-token time ranged from 1.36 to 1.81 s across reruns. For the final report, re-run `scripts/benchmark.py` on an idle Mac. Accuracy did not change between reruns.

## 3. Completed work

| Item | Evidence |
|------|----------|
| Read the full PDF (18 pages) | This documentation |
| Created `docs/` (7 files) and root `README.md` | Files in the repo |
| Installed CMake 4.5.1 | `cmake --version` |
| Git repository initialized; first commit `be66dc5` (README) pushed to `origin/main` (`github.com/sidicksino/edge-nlp-assistant`) | `git log`, `git remote -v` |
| **First result — model sizes (Step 7):** F16 3.09 GB → Q8_0 1.65 GB → Q4_K_M 0.99 GB. Quantize time: Q8_0 1.4 s, Q4_K_M 8.7 s | `ls -l models/`, llama-quantize log |
| Created `.gitignore` (llama.cpp/, models, venv, PDF, …) | File in the repo |

| Created `original-model/`, `models/` and `.venv` (Python 3.12.16) | `python --version` inside `(.venv)` |
| Docs and `.gitignore` committed and pushed (`c31e19e`) | `git push` output |
| Installed Python packages: llama-cpp-python 0.3.38, sentence-transformers 6.3.0, torch 2.15.0, pypdf 7.2.0, streamlit 1.68.0, pandas 3.1.2, numpy 2.5.5, psutil 7.2.2, huggingface_hub 2.5.0 | Import check from `.venv` |

## 4. The 22 PDF steps

| Step | Title | Status |
|------|-------|--------|
| 1 | Install Python, VS Code, build tools | ✅ Python 3.12.16, VS Code, clang, CMake 4.5.1 |
| 2 | Create the project folder and venv | ✅ `original-model/`, `models/`, `.venv` (Python 3.12.16), Git + `.gitignore` |
| 3 | Install Python tools and `requirements.txt` | ✅ All 8 packages import; `requirements.txt` pinned; llama-cpp-python 0.3.38 built with Metal (CPU is still forced with `n_gpu_layers=0`) |
| 4 | Download the original Qwen2.5-1.5B-Instruct | ✅ `model.safetensors` = 3,087,467,144 bytes (2.9 GiB, stored as **bfloat16**), plus config and tokenizer files, from the official `Qwen/Qwen2.5-1.5B-Instruct` |
| 5 | Clone and build llama.cpp | ✅ Cloned into `SINO Edge/llama.cpp/` and built (ggml 1.1.1, commit `18264f8`); `llama-quantize --help` and `convert_hf_to_gguf.py --help` both work. ✅ Conversion venv `llama.cpp/.venv` (torch 2.11.0, transformers 4.57.6, gguf 0.19.0) |
| 6 | Convert to F16 GGUF | ✅ `qwen2.5-1.5b-instruct-f16.gguf` = 3,093,669,536 bytes (2,944.68 MiB, 16.00 bits per weight) |
| 7 | Quantize to Q8_0 and Q4_K_M | ✅ `q8_0` = 1,646,573,216 bytes (1,564.62 MiB, 8.50 BPW, 1.88× smaller); `q4_k_m` = 986,048,672 bytes (934.69 MiB, 5.08 BPW, **3.14× smaller**) |
| 8 | Test the quantized LLM | ✅ `scripts/test_llm.py`: Q4_K_M on CPU (8 threads, ctx 2048, no GPU offload) loaded in 1.61 s, gave a correct one-sentence answer, 38 tokens in 0.67 s (56.6 tokens/s) |
| 9 | Test the embedding model | ✅ `scripts/test_embeddings.py`: 384-dim vectors; car↔automobile **0.806** vs car↔bananas **0.041** → PASS |
| 10 | Choose the test PDF (English, 5–15 pages) | ✅ `my_document.pdf` = *Attention Is All You Need* (arXiv 1706.03762), 15 pages, 2.1 MB; pypdf extracts text from all 15 pages (~39,600 chars). Git-ignored (third-party copyright) |
| 11 | Read and chunk the PDF | ✅ `scripts/test_chunking.py`: 15/15 pages with text, 39,597 chars → **99 chunks** (500 chars, 100 overlap); overlap check PASS |
| 12 | Embed and search | ✅ 99 chunks embedded in 2.15 s (99 × 384). "How many attention heads?" → #1 chunk (score 0.692, p. 5) contains "h = 8 … heads". ⚠️ Found a miss: "What optimizer was used to train the Transformer?" ranks the Adam chunk only #17 (rephrased questions find it #1). The full MiniLM top-3 check over 10 questions (Choice 6) runs after Step 14 |
| 13 | LLM writes the answer | ✅ In-PDF: "…uses 8 parallel attention layers, or heads" (correct). Out-of-PDF (2018 World Cup): "I do not know…" (correct refusal). Optimizer question: "I do not know" because retrieval missed the chunk; the model did **not** invent an answer |
| 14 | Write 10 test questions | ✅ `tests.csv`: 10 question,keyword pairs, each keyword verified in the PDF; used for the first benchmark run |
| 15 | Write the benchmark program | ✅ `scripts/benchmark.py Q4_K_M` added 1 row to `results.csv`: load 1.73 s, accuracy **60%**, retrieval top-3 **80%**, 12.05 tokens/s (PDF definition), writing speed 70.75 tokens/s, first token 1.32 s avg. ⚠️ `memory_mb` = 2015 was inflated by memory-mapping; fixed with `use_mmap=False` (D-21), so this row will be replaced in Step 16 |
| 16 | Benchmark the 3 versions | ✅ `results.csv` has 3 rows (see §2b). Size 3.09 → 1.65 → 0.99 GB; LLM memory 2,916 → 2,039 → 1,353 MB; writing speed 30.6 → 51.9 → 70.3 tokens/s; accuracy 70% / 80% / 60% |
| 17 | Streamlit dashboard (3 tabs) | ✅ `app.py` tested in a browser. **Chat**: sample PDF → 15 pages, 99 chunks; Q4_K_M answered "8 heads" and "d_model 512" correctly, Q8_0 refused the World Cup question; an uploaded 1-page test PDF was answered correctly; switching document clears the old answer. **Compare models**: 4 charts + table from `results.csv` (3.1× smaller, 2.2× less memory, 2.3× faster writing for Q4_K_M). **Live stats**: each question saved (time, model, speed) to `live_stats.csv` and charted. No errors in the server log |
| 18 | Offline test and backup video | ✅ Claude's check: full Q&A with all internet blocked → 0 connection attempts, correct answers; offline dashboard requests all stayed on localhost. User's run with Wi-Fi off (2026-12-02): sample PDF → "The Transformer uses 8 parallel attention layers, or heads" (correct), 1.46 s, first word 1.28 s, 8.2 tokens/s. Video: `Screen Recording 2026-12-02 at 23.26.19.mov` (25 s, kept local). ⚠️ The browser was full screen, so the video does not show the Wi-Fi icon; for the presentation, a version that shows Wi-Fi off and an uploaded PDF would be stronger |
| 19 | Put the work on GitHub | ✅ Code, `requirements.txt` and `results.csv` on `github.com/sidicksino/edge-nlp-assistant` (models not uploaded). README with screenshots, method, benchmark and run steps (2026-12-03) |
| 20 | Create the cloud machine | ⬜ provider (AWS or Azure) not chosen yet |
| 21 | Open port 8501 | ⬜ |
| 22 | Install and start on the cloud | ⬜ |

Other deliverables:
- Report: ✅ written ([FINAL_REPORT.md](FINAL_REPORT.md)); the cloud section is left to fill after Step 22.
- Demo: script ready ([DEMO_SCRIPT.md](DEMO_SCRIPT.md)). The new backup video (Wi-Fi icon visible, a PDF uploaded) is still to record.
- Presentation practice: ⬜

### Desktop app (extra, beyond the course)

| Item | Evidence |
|------|----------|
| macOS DMG (43 MB) and Windows installer (29 MB), built by GitHub Actions | Releases v0.1.0, v0.1.1, v0.1.2 |
| Installed and answering offline on Sidick's Windows PC | Sidick's test, 2026-12-03 |
| PDF, Word (.docx) and text (.txt, .md) import, answers with sources, links and greetings | `test_api.py` 44/44, `test_documents.py` 21/21, `test_answers.py` 24/24 |
| Download website | https://sino-edge.vercel.app |

## 5. Next action

1. Choose AWS or Azure, then do Steps 20–22 (Q4_K_M only, 4 GB RAM or more). See [SETUP.md](SETUP.md) Part 2.
2. Put the public link and the screenshots in [FINAL_REPORT.md](FINAL_REPORT.md) §6.
3. Record the backup video and practice the presentation with [DEMO_SCRIPT.md](DEMO_SCRIPT.md).
4. Stop or delete the cloud machine after the presentation.
