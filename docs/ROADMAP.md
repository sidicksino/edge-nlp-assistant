# SINO Edge — Roadmap

Follows the PDF's 6 phases (A–F) and 22 steps. **Do not move to the next step until its "Done when" check is true.** Status is tracked in [PROGRESS.md](PROGRESS.md).

Suggested schedule (8 days to the 2026-12-10 deadline; the PDF estimates 9–10 hours of work in total):

| Day | Dates | Steps |
|-----|-------|-------|
| 1 | Dec 2–3 | A (1–3), B (4–9) |
| 2 | Dec 4 | C (10–13), D (14–16) |
| 3 | Dec 5 | E (17–18) |
| 4 | Dec 6–7 | F (19–22) |
| 5 | Dec 8–9 | Report, presentation, buffer |

---

## Phase A — Prepare the computer (~30 min)

| Step | Do | Done when |
|------|----|-----------|
| **1** Install tools | Python 3.12 ✅, VS Code ✅, Xcode CLT ✅, CMake ✅ (4.5.1) | `python3.12 --version` ≥ 3.10 **and** `cmake --version` works |
| **2** Project folder | In `SINO Edge/`: create `original-model/`, `models/`, a `.venv` (Python 3.12), and activate it. (`git init` and `.gitignore` already done) | `(.venv)` shows in the terminal prompt |
| **3** Python tools | `pip install` the 8 packages; write `requirements.txt` | All installs finish with no errors |

## Phase B — Make our own quantized models (~2 h)

| Step | Do | Done when |
|------|----|-----------|
| **4** Original model | Download `Qwen/Qwen2.5-1.5B-Instruct` into `original-model/` | `.safetensors`, `config.json` and tokenizer files exist; ~3 GB |
| **5** llama.cpp | Clone into `SINO Edge/llama.cpp/` (git-ignored), build with CMake, install its conversion requirements | `convert_hf_to_gguf.py --help` and `llama-quantize --help` run without error |
| **6** F16 GGUF | Convert → `models/qwen2.5-1.5b-instruct-f16.gguf` | ~3 GB `.gguf` exists |
| **7** Quantize | `llama-quantize` → `q8_0` and `q4_k_m`; record the 3 sizes | 3 files with decreasing sizes (~3 → 1.6 → 1 GB) |
| **8** Test the LLM | Tiny script: load Q4_K_M, ctx 2048, threads ≈ cores, `n_gpu_layers=0`; ask *"Explain quantization in one sentence."* | A readable answer appears |
| **9** Test embeddings | Load MiniLM; compare *car/automobile* with *car/bananas* | car↔automobile score is clearly higher |

## Phase C — Document Q&A (~1.5 h)

| Step | Do | Done when |
|------|----|-----------|
| **10** Test PDF | Pick an English, 5–15 page, text-based PDF → `my_document.pdf` | Text can be selected with the mouse |
| **11** Chunk | pypdf → clean → 500-char chunks with 100 overlap; print the count | Dozens to a few hundred normal-looking chunks |
| **12** Embed + search | Embed the chunks once; embed the question; cosine; top-3. **Run the MiniLM check** (Choice 6) | The top-3 chunks contain a known answer |
| **13** Answer | Instruction + context + question → Q4_K_M, temp 0.1, ~200 tokens | Correct answer for an in-PDF question, *"I do not know"* for an out-of-PDF one |

## Phase D — Measure (~1 h)

| Step | Do | Done when |
|------|----|-----------|
| **14** Test set | 10 questions, each with 1 keyword → `tests.csv` | 10 pairs saved |
| **15** Benchmark | `benchmark.py <model> <pdf>`: load time, per-question time and tokens, keyword accuracy, memory after the run, tokens/s, file size → append to `results.csv` | One run adds 1 row |
| **16** Run 3× | F16, then Q8_0, then Q4_K_M, each as a **separate process** with the **same threads** | `results.csv` has 3 rows; report the results honestly |

## Phase E — Dashboard and offline (~1.5 h)

| Step | Do | Done when |
|------|----|-----------|
| **17** Streamlit `app.py` | Sidebar model picker + size; **Chat** / **Compare models** / **Live stats** tabs | All 3 tabs work at `localhost:8501` |
| **18** Offline test | Run once online → stop → `HF_HUB_OFFLINE=1` → Wi-Fi off → upload and ask → **record a video** | Correct answer with Wi-Fi off, video saved |

## Phase F — Cloud deployment, the milestone (~2 h)

> Check current AWS/Azure prices and free-tier rules first. Free-tier machines (~1 GB RAM) are usually too small. **Delete the VM after the demo.**

| Step | Do | Done when |
|------|----|-----------|
| **19** GitHub | Repo `edge-nlp-assistant`: code, `requirements.txt`, `results.csv`, README. **No** `original-model/` or `models/` | Repo is visible in the browser without the models |
| **20** VM | AWS EC2 *or* Azure VM, Ubuntu, ≥ 4 GB RAM, key file, public IP | Console shows *running*; key and IP saved |
| **21** Port | Inbound rule TCP 8501 | Rule listed |
| **22** Deploy | SSH → install Python, Git, build tools → clone → `pip install -r requirements.txt` → copy **Q4_K_M** (scp or own HF repo) → `streamlit run app.py --server.address 0.0.0.0 --server.port 8501` under `nohup`/`tmux` → screenshots | `http://PUBLIC_IP:8501` opens; link and screenshots are in the report |

## After Step 22

- Report: purpose, functionality, method, results table + comment, deployment (link, service, screenshots), limits and future work.
- Practice the 8-minute presentation (PDF §7) and the teacher Q&A.
- Final checklist (PDF p. 18).
