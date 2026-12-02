# SINO Edge — Tech Stack

All picks follow the PDF's *"My final recommended stack"* (page 8). Versions are not pinned yet; they will be recorded in `requirements.txt` after installation (Step 3).

## 1. AI models

| Role | Model | Source | Size (PDF approx.) | Notes |
|------|-------|--------|--------------------|-------|
| **LLM** (writes answers) | Qwen2.5-1.5B-Instruct, **original weights** | `Qwen/Qwen2.5-1.5B-Instruct` on Hugging Face | ~3 GB | Apache 2.0. Do **not** use any repo with GGUF, GPTQ or AWQ in its name. |
| LLM variant 1 | `qwen2.5-1.5b-instruct-f16.gguf` | **Made by us** (convert) | ~3 GB | Reference model, 16-bit |
| LLM variant 2 | `qwen2.5-1.5b-instruct-q8_0.gguf` | **Made by us** (quantize) | ~1.6 GB | 8-bit |
| LLM variant 3 | `qwen2.5-1.5b-instruct-q4_k_m.gguf` | **Made by us** (quantize) | ~1 GB | 4-bit; the only one deployed to the cloud |
| **Embeddings** (search) | all-MiniLM-L6-v2 | `sentence-transformers/all-MiniLM-L6-v2` | ~90 MB | Not quantized. The test PDF is English, so MiniLM fits. |

**Explicitly excluded:** the local Ollama models `qwen2.5:3b` (Q4_K_M, ready-made) and `bge-m3`. They are not made by us and do not match the assignment workflow. bge-m3 / BGE-small stay only as the PDF's fallback if the MiniLM retrieval check fails (Choice 6).

## 2. Tools and libraries

| Layer | Tool | Responsibility |
|-------|------|----------------|
| Language | Python **3.12** (venv) | All app code. The PDF requires ≥ 3.10; 3.14 is avoided (D-04). |
| Build | Xcode command line tools, **CMake** (Homebrew) | Build llama.cpp |
| Quantization | **llama.cpp** (`convert_hf_to_gguf.py`, `llama-quantize`) | HF → GGUF F16 → Q8_0 / Q4_K_M |
| LLM runtime | **llama-cpp-python** | Load the GGUF in Python, CPU only (`n_gpu_layers=0`) |
| Download | **huggingface_hub** (`hf` CLI) | Fetch the original model |
| PDF | **pypdf** | Extract text |
| Chunking | Our own code | 500 characters, 100 overlap |
| Embeddings | **sentence-transformers** (+ PyTorch) | Run MiniLM |
| Vector search | **NumPy** | Cosine similarity, top-3 (one PDF at a time) |
| Tables | **pandas** | `results.csv`, live stats |
| Memory | **psutil** | RAM measurement in the benchmark |
| Dashboard | **Streamlit** | Sidebar + 3 tabs, port 8501 |
| Code hosting | **GitHub** (repo `edge-nlp-assistant`) | Code, README, `results.csv` (no models) |
| Cloud | **AWS EC2 or Azure VM** (undecided) | Public demo, Ubuntu, ≥ 4 GB RAM |
| Backup access | Same-Wi-Fi URL or a tunnel (ngrok / Cloudflare Tunnel) | Presentation backup |

## 3. Python packages (PDF Step 3)

`llama-cpp-python`, `sentence-transformers`, `pypdf`, `streamlit`, `pandas`, `numpy`, `psutil`, `huggingface_hub`

The conversion script also needs llama.cpp's own `requirements.txt` (PyTorch, transformers, gguf, …). See D-05 for where it is installed.

## 4. Key runtime parameters (from the PDF)

| Parameter | Value |
|-----------|-------|
| Chunk size / overlap | 500 / 100 characters (troubleshooting: 800 chars, top-4) |
| Top-k | 3 |
| Context window | 2048 (1024 if out of memory) |
| Temperature | 0.1 |
| Max answer tokens | ~200 |
| GPU layers | 0 (CPU, edge-like) |
| Threads | ≈ number of CPU cores, the same for every benchmark (see D-07) |
| Port | 8501 |
