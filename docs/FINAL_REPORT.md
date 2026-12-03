# SINO Edge: An On-Device Quantized Edge NLP Assistant

**Final report, NLP Individual Project #26**
Student: Sidick ([@sidicksino](https://github.com/sidicksino)) · December 2026
Code: https://github.com/sidicksino/edge-nlp-assistant · Website: https://sino-edge.vercel.app

---

## 1. Summary

Big AI models need strong servers, money and an internet connection, and many people have none of these. SINO Edge shows that a useful document assistant can run on a normal laptop, **offline**.

We took the original `Qwen2.5-1.5B-Instruct` model and quantized it ourselves with llama.cpp: 16-bit → 8-bit → 4-bit. The 4-bit file is **3.1× smaller** (3.09 GB → 0.99 GB), uses **2.4× less memory** and writes **2.2× faster**. On our 10 test questions it lost **no accuracy** (10/10, the same as 16-bit).

The model answers questions about a user's PDF with RAG (retrieval-augmented generation) and shows the passages it used. We built:

1. the **course dashboard** (Streamlit, 3 tabs: Chat, Compare models, Live stats);
2. as an extra, a **desktop app for macOS and Windows**, published with installers and a download website.

## 2. Purpose

| Goal | How SINO Edge meets it |
|---|---|
| **Private** | Documents, questions and answers never leave the computer. |
| **Offline** | Works with Wi-Fi off once the model files are on the computer (tested, §5.4). |
| **Low cost** | Free software and models. Runs on the CPU, no graphics card needed. |
| **Weak hardware** | The 4-bit model needs about 1.4 GB of memory. |
| **Trustworthy** | Every answer shows its sources, and the model says "I do not know" when the PDF has no answer. |

## 3. Functionality

The course asks for three things: a chat with sources, a model comparison and live stats. We built them twice. First came the Streamlit dashboard (`app.py`). Then the same engine became a desktop app, which is what we present.

| Course requirement | Streamlit dashboard (`app.py`) | Desktop app |
|---|---|---|
| Upload a document, ask, see the answer and 3 sources with scores | Chat tab | Workspace |
| Compare size, memory, speed and accuracy of the 3 versions | Compare models tab (4 charts from `results.csv`) | Models screen + benchmark (§5) |
| Response time and speed of every question | Live stats tab | Performance screen |

### 3.1 Workspace: ask with sources

![Desktop app answering with sources](../site/assets/screens/workspace-light.webp)

*Figure 1. The Workspace. The 4-bit model answers on the left. On the right are the 3 passages it used, with their page numbers and scores.*

### 3.2 Models and Performance

![Models screen](../site/assets/screens/models-light.webp)

*Figure 2. Models screen. Download, switch or delete our 4-bit and 8-bit files. Each download is checked against its SHA-256 checksum.*

![Performance screen](../site/assets/screens/performance-light.webp)

*Figure 3. Performance screen. Memory, CPU, time to the first word, writing speed and a table of recent answers, measured live on the user's own computer.*

### 3.3 What else the app does

- **Installers:** macOS (Apple Silicon, 43 MB) and Windows 10/11 (29 MB), built automatically by GitHub Actions for every release (v0.1.0, v0.1.1, v0.1.2).
- **Files:** PDF, Word (.docx) and text (.txt, .md). Answers cite pages for PDFs and "parts" for the other files.
- **Answers** stream word by word in Markdown, with clickable links found in the document. Greetings get a friendly reply.
- **Tested:** installed on a Windows PC and answering with no internet.

## 4. Method

### 4.1 Quantization (done by us)

| Step | Tool | Result |
|---|---|---|
| Download the original model | `hf download Qwen/Qwen2.5-1.5B-Instruct` | `model.safetensors`, 3.09 GB (bfloat16) |
| Convert to GGUF 16-bit | `convert_hf_to_gguf.py --outtype f16` | F16: 3.09 GB, 16.0 bits per weight |
| Quantize to 8-bit | `llama-quantize … Q8_0` (1.4 s) | Q8_0: 1.65 GB, 8.5 bits per weight |
| Quantize to 4-bit | `llama-quantize … Q4_K_M` (8.7 s) | Q4_K_M: 0.99 GB, 5.08 bits per weight |

**Quantization** stores each model weight with fewer bits. Q8_0 keeps 8 bits per weight plus one scale for each block of 32 weights. Q4_K_M ("K-quant, medium") stores most weights in 4 bits and keeps a few sensitive layers at 6 bits, which is why it averages 5.08 bits per weight. We used no ready-made quantized files.

**Where the models come from.** The originals were downloaded from Hugging Face. Our converted and quantized files are published at https://huggingface.co/sidicksino/sino-edge-models; the desktop app downloads them from there once, checks each file's SHA-256 checksum, and then works offline. The F16 file (3.09 GB) is not published: it had the same accuracy as 4-bit at 3× the size.

| Model | Role | Original (source) | Our file (direct download) | Size |
|---|---|---|---|---:|
| Qwen2.5-1.5B-Instruct, **4-bit Q4_K_M** (default) | Writes the answers | [Qwen/Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) (Alibaba, Apache 2.0) | [qwen2.5-1.5b-instruct-q4_k_m.gguf](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf) | 0.99 GB |
| Qwen2.5-1.5B-Instruct, **8-bit Q8_0** | Writes the answers (optional) | same as above | [qwen2.5-1.5b-instruct-q8_0.gguf](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/qwen2.5-1.5b-instruct-q8_0.gguf) | 1.65 GB |
| all-MiniLM-L6-v2, **GGUF F32** | Meaning search (embeddings) | [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0) | [all-minilm-l6-v2-f32.gguf](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/all-minilm-l6-v2-f32.gguf) | 91 MB |

### 4.2 RAG pipeline

```
PDF → text per page (pypdf) → chunks of 500 characters, 100 overlap
    → embeddings (all-MiniLM-L6-v2, 384 numbers each) + BM25 keyword index
question → top 3 chunks (hybrid search, reciprocal rank fusion)
    → prompt with the 3 chunks → Qwen2.5-1.5B GGUF (llama-cpp-python, CPU only)
    → answer + sources
```

Settings: CPU only (`n_gpu_layers = 0`, like a real edge device), 8 threads, context 2,048 tokens, temperature 0.1, at most 200 new tokens.

**Hybrid search (our improvement).** The guide's method is MiniLM cosine similarity alone. On our test set it missed 2 of 10 answers *before the model was even asked*: the chunk about the Adam optimizer ranked 17th and the one about "2048" ranked 9th. We added BM25 keyword search and merged the two rankings with reciprocal rank fusion (k = 60). That brought both chunks into the top 3.

### 4.3 Benchmark

- `tests.csv`: 10 questions about the test PDF (*Attention Is All You Need*, 15 pages, 99 chunks). Each has a keyword that a correct answer must contain.
- `scripts/benchmark.py` runs each model in its own process, so memory is measured fairly. It records file size, load time, model memory, tokens per second, time to the first word, accuracy, and whether the right chunk was in the top 3.
- To avoid tuning to the test, we wrote 10 more questions (`tests_holdout.csv`) **before** changing anything, and used them only to check.

### 4.4 Tools

Python 3.12 · llama.cpp · llama-cpp-python · Qwen2.5-1.5B-Instruct · sentence-transformers (all-MiniLM-L6-v2) · BM25 (own code) · NumPy · pypdf · pandas · psutil · Streamlit.
Desktop: Tauri 2 (Rust) · React 19 · Tailwind CSS v4 · FastAPI · PyInstaller · GitHub Actions · Hugging Face (model hosting) · Vercel (website).

## 5. Results

### 5.1 Original vs 8-bit vs 4-bit

Apple M1 Pro laptop, CPU only, 8 threads, the same 10 questions (`results.csv`):

| Model | File size | Model memory | Load time | Writing speed | First word | Avg. answer | Accuracy | Right chunk in top 3 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| F16 (16-bit) | 3.09 GB | 3,240 MB | 0.89 s | 31.2 tok/s | 0.98 s | 1.54 s | 100% | 100% |
| Q8_0 (8-bit) | 1.65 GB | 2,041 MB | 2.17 s | 55.9 tok/s | 1.02 s | 1.33 s | 100% | 100% |
| **Q4_K_M (4-bit)** | **0.99 GB** | **1,350 MB** | 1.38 s | **69.6 tok/s** | 1.53 s | 1.78 s | **100%** | **100%** |

![Benchmark charts: size, memory, writing speed and accuracy](images/benchmark-charts.jpg)

*Figure 4. The three versions compared. Grey is 16-bit, cyan 8-bit, violet our 4-bit.*

**Comment:**

- **Size and memory** fall as expected: the 4-bit model is 3.1× smaller and uses 2.4× less memory than 16-bit.
- **Writing speed** more than doubles. Writing text on a CPU is limited by how many bytes of weights must be read for each new token, and 4-bit reads about a third as many.
- **Time to the first word does not improve.** Before writing, the model must read the whole prompt (the 3 chunks, about 400 tokens). That step is limited by computation, not memory, and unpacking 4-bit numbers costs a little extra work. So the full answer time (1.3–1.8 s) is about the same for all three models; the 4-bit model wins on size, memory and long answers.
- **Load time is not ordered by size.** llama.cpp rearranges the 8-bit and 4-bit weights for the ARM CPU while loading, and the 16-bit file is copied as-is.
- **Measurement note:** these speeds were measured while the laptop was busy (other apps open), and the 4-bit first-word time ranged from 1.36 to 1.81 s across reruns. Accuracy was the same in every rerun.

### 5.2 Effect of hybrid search (accuracy F16 / Q8_0 / Q4_K_M)

| Search | Test set (10) | Held-out set (10) | Right chunk in top 3 |
|---|---|---|---|
| MiniLM only (guide's method) | 70 / 80 / 60% | 80 / 80 / 80% | 80% |
| **MiniLM + BM25 (kept)** | **100 / 100 / 100%** | **90 / 90 / 90%** | **95%** |

![Accuracy with meaning-only search vs hybrid search](images/hybrid-search-chart.jpg)

*Figure 5. Accuracy on the 10 test questions with each kind of search.*

- With MiniLM only, the 4-bit model lost one more answer than 16-bit: it gave the English–French BLEU score instead of the English–German one.
- With better chunks, **all three models give the same answers**, so the 4-bit model loses nothing on these questions.
- The one held-out "miss" is in fact right: the model said "Penn Treebank", and our keyword expected the longer "Wall Street Journal". We left it as a miss rather than change the test after seeing the results.
- Stricter prompt rules were also tried. They gave no gain and made the answers too short, so they were turned off.
- Questions outside the PDF (the World Cup, the capital of France) are still refused with "I do not know".

### 5.3 What 4-bit costs

On these 20 questions, nothing. With the weaker search, 4-bit lost **one answer in ten**. That's the honest size of the loss: small, and smaller than the gain from better retrieval. The memory saved (1.9 GB) is what lets the model run on weak computers.

### 5.4 Offline test (Step 18)

1. We ran the app once online, so MiniLM was saved on the computer.
2. Then we restarted it with `HF_HUB_OFFLINE=1` and turned Wi-Fi off.
3. We asked "How many attention heads?" and got the correct answer ("8 parallel attention layers, or heads") in 1.46 s.

A second test blocked all network access in the code: answers were still correct, with 0 connection attempts. A screen recording was made as a backup. The desktop app was also used offline on a Windows PC.

## 6. Deployment

> **To fill after Step 22.**

| Item | Value |
|---|---|
| Cloud service | AWS EC2 / Azure VM *(choose one)* |
| Machine | Ubuntu, ≥ 4 GB RAM *(size and region)* |
| Model | Q4_K_M only |
| Public link | `http://PUBLIC_IP:8501` |
| Screenshots | the app at the public link; the console showing the running machine |

The cloud version is **not offline**: documents travel to a remote machine. The offline claim is shown on the laptop. The machine will be stopped after the presentation to avoid charges.

Also published:

- **Code:** GitHub, `sidicksino/edge-nlp-assistant`.
- **Desktop installers:** GitHub Releases.
- **Website:** https://sino-edge.vercel.app.
- **Our quantized models:** https://huggingface.co/sidicksino/sino-edge-models.

## 7. Limits

- **Small model:** a 1.5-billion-parameter model can still misread a passage or give a short answer. The sources let the user check.
- **Small test set:** 10 + 10 keyword questions on one PDF. One answer is worth 10 points, so small differences are within noise. A keyword check also can't judge answer quality.
- **Text only:** scanned PDFs and images have no text to read (no OCR yet).
- **One document at a time:** in the dashboard and in each chat of the desktop app.
- **First word ≈ 1–1.5 s on a fast laptop:** an older CPU will be slower.
- **Measurements on one machine** (Apple M1 Pro). The Windows app was tested for correctness, not benchmarked.
- **Unsigned installers:** macOS and Windows show a warning on first launch.

## 8. Future work

- A bigger test set with several PDFs, and a quality score beyond keywords (for example, a judge model or human ratings).
- Other small models (Llama 3.2 1B, Qwen2.5-0.5B) and other quantizations (Q5_K_M, Q3_K).
- OCR for scanned PDFs and images.
- Questions across several documents at once.
- Benchmarks on Windows and on weaker hardware, and a mobile version.

## 9. Conclusion

Quantization made a capable language model about 3× smaller and 2× faster at writing, so it runs on an ordinary laptop with no internet and no graphics card. Good retrieval mattered more than the number of bits: with hybrid search, the 4-bit model matched the 16-bit original on every test question. The result is a private, free document assistant, available both as the course dashboard and as an installable desktop app.

## References

1. Qwen Team. *Qwen2.5-1.5B-Instruct.* Hugging Face, 2024. Apache 2.0. https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct
2. G. Gerganov et al. *llama.cpp* and the GGUF format. GitHub. MIT. https://github.com/ggml-org/llama.cpp
3. N. Reimers, I. Gurevych. *Sentence-BERT.* EMNLP 2019 (all-MiniLM-L6-v2, Apache 2.0). https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2
4. S. Robertson, H. Zaragoza. *The Probabilistic Relevance Framework: BM25 and Beyond.* 2009.
5. G. Cormack, C. Clarke, S. Büttcher. *Reciprocal Rank Fusion.* SIGIR 2009.
6. P. Lewis et al. *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks.* NeurIPS 2020.
7. A. Vaswani et al. *Attention Is All You Need.* NeurIPS 2017 (test document).
8. Sidick (sidicksino). *SINO Edge models* (our F16→Q8_0/Q4_K_M quantizations and MiniLM GGUF). Hugging Face, 2026. https://huggingface.co/sidicksino/sino-edge-models
