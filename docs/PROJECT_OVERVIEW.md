# SINO Edge — Project Overview

> **Source of truth:** `Project26_Complete_Guide (1).pdf` (18 pages, in the project root).
> The PDF calls the project *"Project #26 – On-Device Quantized Edge NLP Assistant"*. **SINO Edge** is our product name for it.
> **Due date:** December 10, 2026 (stated in the PDF).

## 1. What SINO Edge is

SINO Edge is a small AI app that answers questions about a PDF document **fully offline**. It uses a language model that **we shrink ourselves with quantization**.

The project is **not** about building a new model. It is about three things:

1. Taking an original 16-bit model and making it smaller (8-bit and 4-bit).
2. Running it on ordinary hardware (CPU only).
3. **Measuring** what we gained and what we lost. The PDF says the measurement table is what makes it a real project.

## 2. Objectives

| # | Objective | Where in PDF |
|---|-----------|--------------|
| O1 | Quantize an LLM yourself: original → GGUF 16-bit → 8-bit → 4-bit, with llama.cpp | §3B, Choice 3, Steps 4–7 |
| O2 | Answer questions about a PDF with RAG (retrieval + generation) | §3A, Steps 10–13 |
| O3 | Prove quantization works: size, load time, memory, speed, accuracy for all 3 versions | Choice 9, Steps 14–16 |
| O4 | Show everything in a 3-tab Streamlit dashboard | Choice 8, Step 17 |
| O5 | Prove it works with **no internet** | Step 18 |
| O6 | Deploy on **AWS EC2 or Azure VM** (milestone) | Choice 10, Steps 19–22 |

## 3. Functional requirements

| ID | Requirement |
|----|-------------|
| F1 | Upload a PDF (text-based, not scanned). |
| F2 | Extract text with pypdf, clean whitespace, and cut it into **500-character chunks with 100-character overlap**. |
| F3 | Embed the chunks and the question with **all-MiniLM-L6-v2**. |
| F4 | Retrieve the **top 3** chunks by cosine similarity. |
| F5 | Generate the answer with Qwen2.5-1.5B-Instruct (GGUF) using the prompt *"Answer only using the context. If the answer is not in the context, say I do not know"*, temperature **0.1**, about **200** max tokens. |
| F6 | Show the answer and a **"Sources used"** box with the 3 chunks and their similarity scores. |
| F7 | Sidebar: choose a model file from `models/`, show its size, and load it once (cached). |
| F8 | **Tab 1 – Chat**: upload, ask, answer, sources. |
| F9 | **Tab 2 – Compare models**: read `results.csv`, draw **4 bar charts** (file size, memory, speed, accuracy) with the full table below. |
| F10 | **Tab 3 – Live stats**: after each question, record the response time and speed, and show them in a **line chart and a table**. |

## 4. Non-functional requirements

| ID | Requirement |
|----|-------------|
| N1 | **Offline** after first download (`HF_HUB_OFFLINE=1`, Wi-Fi off). |
| N2 | **CPU-only** inference for fair comparison: `n_gpu_layers=0`, context 2048, threads ≈ CPU cores, same thread count for every run. |
| N3 | Free / open-source tools and models (Qwen2.5-1.5B is Apache 2.0). |
| N4 | Runs on a laptop with 8 GB RAM (4 GB with the 4-bit model) and about 5 GB free disk. |
| N5 | Cloud: Ubuntu, ≥ 4 GB RAM, port 8501, **4-bit model only**. Stop or delete the machine after the demo. |

## 5. Expected deliverables (PDF final checklist)

- [ ] Works on the laptop **and offline**
- [ ] Model quantized **by us** (16-bit, 8-bit, 4-bit made with llama.cpp)
- [ ] `results.csv` with **3 rows** (16-bit, 8-bit, 4-bit)
- [ ] Dashboard with **Chat, Compare models, Live stats** tabs
- [ ] Deployed on **AWS or Azure** (working link and screenshots)
- [ ] Code on **GitHub** with a README (no model files)
- [ ] **Backup screen video** of the offline demo
- [ ] **Report**: purpose, functionality, method, results, deployment, limits and future work
- [ ] Practiced the **8-minute presentation** and the teacher questions (PDF §7)
- [x] Confirmed with the teacher that Project #26 is ours (*confirmed by Sidick, 2026-12-02*)

## 6. Out of scope

- Training or fine-tuning a model.
- Using ready-made quantized files (any Hugging Face repo with GGUF, GPTQ or AWQ in its name).
- Using the existing local Ollama models (`qwen2.5:3b`, `bge-m3`) as substitutes. See [DECISIONS.md](DECISIONS.md) D-02.
- Scanned PDFs or OCR.
- Multi-document storage (one PDF at a time; see D-06).

See also: [ARCHITECTURE.md](ARCHITECTURE.md) · [ROADMAP.md](ROADMAP.md) · [PROGRESS.md](PROGRESS.md)
