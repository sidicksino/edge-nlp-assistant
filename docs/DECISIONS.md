# SINO Edge — Decisions

Status keys: ✅ decided · 🟡 proposed (confirm before the related step) · ❓ open

## Decided

| ID | Decision | Alternatives | Reason |
|----|----------|--------------|--------|
| D-01 ✅ | LLM = **Qwen2.5-1.5B-Instruct, original HF weights**. We make F16, Q8_0 and Q4_K_M ourselves with llama.cpp | 0.5B (if hardware is weak), 3B, Llama 3.2 1B | PDF pick; Apache 2.0; 32 GB RAM is plenty |
| D-02 ✅ | **Do not** use the local Ollama `qwen2.5:3b` (Q4_K_M) or `bge-m3` | Reuse them | They are ready-made, not quantized by us, and a different model. This breaks the core requirement |
| D-03 ✅ | Embeddings = **all-MiniLM-L6-v2**, not quantized | BGE-small, bge-m3 | PDF pick; the test PDF is English. Fall back only if the Step 12 retrieval check fails |
| D-04 ✅ | **Python 3.12** venv | 3.11; 3.14 (system default) | 3.14 is very new; prebuilt wheels for torch / llama-cpp-python may be missing |
| D-06 ✅ | **NumPy** cosine search, **one PDF** at a time | ChromaDB, FAISS | Matches the tutorial; simplest; offline |
| D-09 ✅ | Project root = **`SINO Edge/`** folder; GitHub repo = **`edge-nlp-assistant`** | `edge-nlp-assistant/` subfolder | Sidick's choice. Product name stays *SINO Edge*; repo name matches the PDF |
| D-11 ✅ | llama.cpp cloned **inside** the project at `SINO Edge/llama.cpp/` and **git-ignored**, so it is never pushed. *(Changed 2026-12-02 by Sidick; the earlier plan was to put it next to the project)* | Next to the project (PDF wording) | Everything stays in one folder; `.gitignore` keeps the repo small |
| D-10 ✅ | **Do not commit the assignment PDF** (it is in `.gitignore`) | Commit it | It is personal course material ("Prepared for Sidick") |
| D-18 ✅ | GitHub remote: `https://github.com/sidicksino/edge-nlp-assistant` (branch `main`) | — | Created by Sidick on 2026-12-02 |
| D-12 ✅ | Runner = **llama-cpp-python** for the app and the benchmark; Ollama is not used | Ollama, LM Studio, ONNX | PDF pick; one toolchain; exact measurements |
| D-13 ✅ | Dashboard = **Streamlit**, tabs **Chat / Compare models / Live stats** | Gradio, Flask | PDF pick |

## Proposed (confirm before the step)

| ID | Proposal | Alternatives | Why it matters |
|----|----------|--------------|----------------|
| D-05 🟡 | Install llama.cpp's **conversion requirements in a separate venv** (`llama.cpp/.venv`), not the app venv. Used only for Step 6 | One venv (the PDF troubleshooting implies this) | **Confirmed need:** llama.cpp's convert requirements pin `torch==2.11.0`, while the app uses `torch==2.15.0`. A shared venv would downgrade the app's torch |
| D-07 🟡 | Benchmark with **`n_threads=8`** (the M1 Pro performance cores), the same for all 3 runs | 10 (all cores) | The PDF says "close to the number of cores". The 2 efficiency cores can make timing noisy. **Hardware-dependent** |
| D-08 ✅ | Code layout: `sino_edge/` package + `scripts/` + `app.py`; test file `tests.csv` (`question,keyword`) | Single scripts; `tests.json` | The PDF names the file only "tests", with no format |
| D-14 ✅ | Accuracy = **case-insensitive** keyword substring match | Exact case | The PDF says "contains the keyword"; case is not specified |
| D-15 ✅ | **Memory** = process RSS (psutil) after the 10 questions; also note peak RSS | RSS only | llama.cpp memory-maps the GGUF file, so RSS depends on which pages are touched. "After the model has worked" (PDF) gives realistic values |
| D-16 🟡 | Live stats kept in `st.session_state` **and** appended to `live_stats.csv` (git-ignored) | Session only | The PDF says "save" but not where |
| D-17 🟡 | Convert with `--outtype f16` as the PDF says, even though the original weights are stored in BF16 | `bf16` | The PDF and the assignment call it "16-bit/FP16". The BF16→F16 loss is negligible for this model |
| D-19 ✅ | **Speed metric:** report (a) total response time per question, (b) tokens/s = generated tokens ÷ total generation time (the PDF's definition), and (c) prompt-processing time measured separately with streaming (time to first token) | Only (b) | Step 13 showed 7.8–10.9 tokens/s with a ~3-chunk prompt vs 56.6 tokens/s with a short prompt (Step 8). On CPU, reading the ~400-token prompt dominates the time, so (b) alone hides where the time goes |
| D-20 ✅ | **Retrieval quality:** keep MiniLM + 500/100 chunks + top-3, and add BM25 keyword search (see D-22) | Switch to BGE-small; top-4 / 800-char chunks | Benchmark: MiniLM alone found 8/10 answer chunks (misses: Adam, 2048) on all 3 models. Solved by D-22 without changing MiniLM or the chunk settings |
| D-21 ✅ | **Load the model with `use_mmap=False`** in `load_llm` so `memory_mb` shows real RAM use. Same setting for all 3 models | Keep memory-mapping (default) | First Q4_K_M run reported 2,015 MB for a 0.94 GB file. llama.cpp's own log shows the real allocations: 934 MiB repacked weights (`CPU_REPACK`) + 183 MiB embeddings table + 56 MiB KV cache + 317 MiB compute buffer ≈ **1.49 GB**. The extra ~0.6 GB is file pages that were read while repacking and still count in RSS. Metal compute buffer = 0 MiB, confirming a true CPU run. **Check after the change:** Q4_K_M process RSS 1,390 MB after a run (was 2,133 MB), load 1.37 s. Approved by Sidick 2026-12-02 |
| D-22 ✅ | **Hybrid search:** rank chunks by MiniLM similarity AND BM25 keyword score, merged with reciprocal rank fusion (constant 60, keyword weight 2); still top-3 chunks. `SEARCH_MODE = "hybrid"` in `config.py`. Stricter prompt rules were tested and **not** kept | MiniLM only (PDF default); top-4/5 chunks; prompt rules; a reranker model (extra download) | Chosen on `tests.csv`, checked on 10 new held-out questions (`tests_holdout.csv`). Accuracy (all 3 models): 60–80% → **100%** on tests.csv, 80% → **90%** on held-out; search top-3 80% → 100% / 90%. Prompt rules: no gain, shorter answers. Refusals unchanged. Code: `sino_edge/retrieval.py`; check: `scripts/eval_retrieval.py`, `experiments.csv`. Approved by Sidick 2026-12-03 ("do all three": hybrid, prompt rules, held-out questions) |
| D-23 ✅ | **Desktop app (extension):** Tauri 2 + React + TypeScript + Tailwind + shadcn/ui; thin FastAPI layer over `sino_edge/` packaged with PyInstaller; MiniLM runs as GGUF through llama.cpp in the desktop build (no PyTorch shipped); SQLite + .npy per document; Q4_K_M/Q8_0 downloaded on first launch; unsigned installers; Windows built in GitHub Actions. Streamlit app unchanged. Plan: [DESKTOP_PLAN.md](DESKTOP_PLAN.md) | Electron (more RAM); wrapping Streamlit; FAISS + BGE-M3 (suggested by a ChatGPT prompt; BGE-M3 excluded by project rule, FAISS not needed at this size); shipping PyTorch (619 MB) | Embedding test: GGUF MiniLM = identical vectors (cosine 1.0000) and identical search (100% / 90%); 1.8 s to index the 15-page PDF, 3 ms per question, ~220 MB. Chosen by Sidick 2026-12-03: desktop first (before Steps 19–22), keep PyTorch local only, Windows PC available, unsigned |

## Open questions ❓

| ID | Question | Blocks | Notes |
|----|----------|--------|-------|
| Q-01 | **AWS EC2 or Azure VM?** And which instance size? | Step 20 | Need ≥ 4 GB RAM (e.g. a 2 vCPU / 4 GB class). Check current prices; free-tier 1 GB machines are too small. Do you have student credits (AWS Educate / Azure for Students)? |
| Q-02 ✅ | Test PDF: *Attention Is All You Need* (Vaswani et al., 2017, arXiv 1706.03762), 15 pages. Kept local only | Step 10 | Chosen 2026-12-02. Rich in exact facts (8 heads, 6 layers, BLEU 28.4), good for keyword accuracy |
| Q-03 | How to get Q4_K_M onto the VM: **scp** or your own **Hugging Face model repo**? | Step 22 | scp is simpler; HF needs an account and token |
| Q-04 | Does the original assignment text (not this guide) require **ONNX** too? | — | The PDF mentions "GGUF/ONNX in your assignment text". We only have the guide. Plan: GGUF only, unless the teacher requires ONNX |
| Q-05 | Is a **report template / length / format** required? | Report | Not specified in the PDF |

## Conflicts and inconsistencies found in the PDF

| # | Conflict | Resolution |
|---|----------|-----------|
| C-1 | Cloud RAM: Phase F and §6 say **≥ 4 GB**; Troubleshooting says **2 GB or more** | Follow **≥ 4 GB** (stricter; the app loads PyTorch + MiniLM + a 1 GB GGUF) |
| C-2 | Folder name `edge-nlp-assistant` vs our `SINO Edge` | D-09 |
| C-3 | Step 5: "on Apple chips the build uses the GPU automatically"; Step 8: run on the CPU | Build with Metal (default) but always run with `n_gpu_layers=0`, `offload_kqv=False` and `op_offload=False` (all three are needed for a strict CPU run in llama-cpp-python 0.3.38) for fair CPU measurements. Note: llama-cpp-python on macOS also builds with Metal by default; `n_gpu_layers=0` still keeps inference on the CPU |
| C-4 | Model sizes are "approximate" | Report the **measured** sizes from Step 7 |
| C-5 | Version skew: GGUF files are made with the latest llama.cpp but run with the llama.cpp bundled in llama-cpp-python | Low risk for the Qwen2 architecture; if loading fails, update llama-cpp-python or rebuild it |
| C-7 | The paper gives two different EN-FR BLEU scores for the big model: **41.8** (abstract) and **41.0** (section 6.1) | That fact is **not** used in `tests.csv`, to keep the keyword test fair |
| C-6 | Benchmarks run on an M1 Pro Mac; the cloud runs x86 Linux | The Compare tab shows **laptop** numbers. State this clearly in the report |
