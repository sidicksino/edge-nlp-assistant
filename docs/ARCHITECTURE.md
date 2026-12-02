# SINO Edge — Architecture

> Status: **design only**. No code exists yet (see [PROGRESS.md](PROGRESS.md)). The file names below are planned.

## 1. Two AI models, two different jobs

| | Model 1: Embedding | Model 2: Language model (LLM) |
|---|---|---|
| Model | `sentence-transformers/all-MiniLM-L6-v2` | `Qwen/Qwen2.5-1.5B-Instruct` (original weights) |
| Job | **Find** the right chunks (search) | **Write** the answer |
| Input | A chunk, or the question | The question plus the 3 best chunks |
| Output | A vector (384 numbers) | Text |
| Quantized? | **No** (about 90 MB, nothing to gain) | **Yes**, by us: F16 → Q8_0 → Q4_K_M |
| Runtime | sentence-transformers (PyTorch) | llama-cpp-python (llama.cpp) |

> If the teacher asks *"which model did you quantize?"*, the answer is **the LLM**.

## 2. Pipeline A — Building the models (offline, done once)

```text
Hugging Face: Qwen/Qwen2.5-1.5B-Instruct (.safetensors, ~3 GB)
        │  hf download → original-model/
        ▼
llama.cpp/convert_hf_to_gguf.py  --outtype f16
        │
        ▼
models/qwen2.5-1.5b-instruct-f16.gguf      (reference, ~3 GB)
        │  llama.cpp/build/bin/llama-quantize
        ├────────────► models/qwen2.5-1.5b-instruct-q8_0.gguf    (~1.6 GB)
        └────────────► models/qwen2.5-1.5b-instruct-q4_k_m.gguf  (~1 GB)
```

The sizes are the PDF's approximations. The real sizes will be measured in Step 7.

## 3. Pipeline B — Answering a question (runtime RAG)

```text
 PDF ──► pypdf: extract text ──► clean whitespace ──► chunk (500 chars, 100 overlap)
                                                            │
                                                            ▼
                                              MiniLM: embed all chunks (once per PDF)
                                                            │  NumPy matrix (N × 384)
 Question ──► MiniLM: embed question ──► cosine similarity vs all chunks ──► top-3
                                                                              │
                         prompt = instruction + context (3 chunks) + question
                                                                              ▼
                     llama-cpp-python: selected GGUF, CPU, ctx 2048, temp 0.1, max ~200 tokens
                                                                              │
                                                                              ▼
                  Dashboard: answer + "Sources used" (3 chunks + scores) + live stats row
```

## 4. Pipeline C — Benchmark

```text
for model in [f16, q8_0, q4_k_m]:          # one separate process per model (fair memory)
    build chunks + embeddings for the test PDF
    load LLM on CPU  ─► load time
    for each of the 10 questions in tests:
        full RAG Q&A  ─► time, tokens generated, keyword hit?
    measure memory after the model has worked (psutil)
    append 1 row to results.csv: file size, load time, memory, tokens/s, accuracy %
```

## 5. Components (planned modules)

| Component | Planned file | Responsibility |
|-----------|--------------|----------------|
| PDF reader + chunker | `sino_edge/document.py` | pypdf extraction, cleaning, fixed-size overlapping chunks |
| Embedder + retriever | `sino_edge/retrieval.py` | Load MiniLM, embed, cosine similarity, top-k |
| LLM wrapper | `sino_edge/llm.py` | Load GGUF on CPU, build prompt, generate, count tokens and time |
| RAG pipeline | `sino_edge/rag.py` | Glue: question → retrieve → generate → answer + sources + stats |
| Smoke tests | `scripts/test_llm.py`, `scripts/test_embeddings.py` | PDF Steps 8 and 9 |
| Benchmark | `scripts/benchmark.py` | PDF Step 15; writes `results.csv` |
| Test set | `tests.csv` | 10 `question,keyword` pairs (Step 14) |
| Dashboard | `app.py` | Streamlit with the sidebar and the 3 tabs |

Module names are a proposal (D-08). The PDF only fixes the names `app`, `tests`, `results.csv` and `requirements.txt`.

## 6. Dashboard layout

```text
┌ Sidebar ─────────────┐ ┌ Tabs ───────────────────────────────────────────────┐
│ Model: [select .gguf]│ │ [Chat]  [Compare models]  [Live stats]              │
│ Size: 0.99 GB        │ │                                                     │
│ (loaded once, cached)│ │ Chat: upload PDF → question → Ask → answer          │
└──────────────────────┘ │       └ "Sources used": 3 chunks + similarity scores│
                         │ Compare: 4 bar charts (size, memory, speed, accuracy)│
                         │          + full results.csv table                    │
                         │ Live stats: line chart + table (time, tokens/s)      │
                         └─────────────────────────────────────────────────────┘
```

## 7. Offline (local) vs cloud deployment

| | **Local offline** (the main claim) | **Cloud** (the milestone) |
|---|---|---|
| Where | Sidick's Mac, `localhost:8501` | AWS EC2 or Azure VM (Ubuntu, ≥ 4 GB RAM), `http://PUBLIC_IP:8501` |
| Internet | **Not needed** after the first download (`HF_HUB_OFFLINE=1`, Wi-Fi off) | Required: users reach it over the internet |
| Privacy | Documents never leave the laptop | Documents are uploaded to a remote machine, so it is **not offline** |
| Models | F16, Q8_0, Q4_K_M | **Q4_K_M only** |
| Benchmarks | Generated here (`results.csv`) | Uses the committed `results.csv` (no re-benchmark) |
| Who can use it | Only you (or the same Wi-Fi, or a tunnel as backup) | Anyone with the link. Share it only with the teacher, then delete the VM |

> The offline claim must be demonstrated **from the laptop**, never from the cloud (PDF §6).

## 8. Folder layout (target)

```text
SINO Edge/                       ← project root = Git repo "edge-nlp-assistant"
├── Project26_Complete_Guide (1).pdf   (git-ignored — see D-10)
├── .gitignore
├── llama.cpp/                   (git-ignored, cloned and built here — see D-11)
├── README.md
├── docs/
├── original-model/              (git-ignored, ~3 GB)
├── models/                      (git-ignored, 3 GGUF files)
├── sino_edge/                   (package code)
├── scripts/                     (smoke tests, benchmark)
├── app.py
├── tests.csv
├── results.csv
├── requirements.txt
└── .venv/                       (git-ignored, Python 3.12)
```
