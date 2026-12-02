# SINO Edge

**An offline, on-device PDF question-answering assistant powered by a language model we quantized ourselves.**

*NLP Individual Project #26 — "On-Device Quantized Edge NLP Assistant" · Due December 10, 2026*

> **Status:** 🚧 Planning and documentation. No code or models have been built yet. See [docs/PROGRESS.md](docs/PROGRESS.md).

## What it does

Upload a PDF, ask a question, and get an answer based only on that document, with the source passages shown. Everything runs **locally on the CPU with no internet**.

A dashboard with three tabs:

- **Chat**: upload a PDF, ask, and see the answer plus the 3 *Sources used* with similarity scores
- **Compare models**: size, memory, speed and accuracy of the 16-bit, 8-bit and 4-bit models
- **Live stats**: response time and tokens/second for every question

## How it works

1. **Quantization (done once, by us):** the original `Qwen/Qwen2.5-1.5B-Instruct` → GGUF **F16** → **Q8_0** and **Q4_K_M** with llama.cpp. No ready-made quantized files are used.
2. **RAG:** pypdf → 500-character chunks (100 overlap) → **all-MiniLM-L6-v2** embeddings → NumPy cosine top-3 → Qwen GGUF via **llama-cpp-python** → answer.
3. **Benchmark:** 10 keyword questions per model, saved to `results.csv`.

| | Local (offline) | Cloud (milestone) |
|---|---|---|
| Runs on | Laptop, `localhost:8501` | AWS EC2 or Azure VM, `PUBLIC_IP:8501` |
| Internet | Not needed | Required |
| Models | F16, Q8_0, Q4_K_M | Q4_K_M only |

## Documentation

| Doc | Contents |
|-----|----------|
| [Project overview](docs/PROJECT_OVERVIEW.md) | Objectives, requirements, deliverables |
| [Architecture](docs/ARCHITECTURE.md) | Components, data flow, offline vs cloud |
| [Tech stack](docs/TECH_STACK.md) | Models, tools and their roles |
| [Roadmap](docs/ROADMAP.md) | The 22 steps across phases A–F |
| [Progress](docs/PROGRESS.md) | Verified status |
| [Decisions](docs/DECISIONS.md) | Choices, alternatives, open questions |
| [Setup](docs/SETUP.md) | Environment and run instructions |

## Quick start (once implemented)

```bash
cd "SINO Edge" && source .venv/bin/activate
streamlit run app.py
```

Full instructions: [docs/SETUP.md](docs/SETUP.md). Model files (`original-model/`, `models/`) are not stored in Git.

## Tech

Python 3.12 · llama.cpp · llama-cpp-python · Qwen2.5-1.5B-Instruct · sentence-transformers (all-MiniLM-L6-v2) · pypdf · NumPy · pandas · psutil · Streamlit · AWS/Azure

## Licenses

Qwen2.5-1.5B-Instruct: Apache 2.0. all-MiniLM-L6-v2: Apache 2.0. llama.cpp: MIT.
# edge-nlp-assistant
