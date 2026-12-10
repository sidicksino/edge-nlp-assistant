<div align="center">

<img src="site/assets/icon.png" width="96" alt="SINO Edge icon" />

# SINO Edge

### Chat with your documents. Nothing leaves your computer.

An offline desktop app that answers questions about your PDF, Word, PowerPoint and text files and shows the pages it used.<br />
The AI is a language model we quantized ourselves. It runs on your own CPU, with no account, no cloud and no internet.

[![Latest release](https://img.shields.io/github/v/release/sidicksino/edge-nlp-assistant?label=release&color=6d55f2)](https://github.com/sidicksino/edge-nlp-assistant/releases/latest)
![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-111318?logo=apple)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-13a8b3?logo=windows)
![Offline](https://img.shields.io/badge/works-offline-1f9d58)
![Model](https://img.shields.io/badge/model-Qwen2.5--1.5B%20Q4__K__M-e9a23b)

[**Website**](https://sino-edge.vercel.app) · [**Download for Mac**](https://github.com/sidicksino/edge-nlp-assistant/releases/latest/download/SINO-Edge-macOS-arm64.dmg) · [**Download for Windows**](https://github.com/sidicksino/edge-nlp-assistant/releases/latest/download/SINO-Edge-Windows-x64-setup.exe)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/assets/screens/workspace.webp" />
  <img src="site/assets/screens/workspace-light.webp" width="900" alt="SINO Edge answering questions about a research paper, with the source passages and page numbers on the right" />
</picture>

</div>

---

## Contents

- [Why SINO Edge](#why-sino-edge)
- [A look inside the app](#a-look-inside-the-app)
- [How it works](#how-it-works)
- [Benchmark: 16-bit vs 8-bit vs 4-bit](#benchmark-16-bit-vs-8-bit-vs-4-bit)
- [Models and where they come from](#models-and-where-they-come-from)
- [Install](#install)
- [Run from source](#run-from-source)
- [Project structure](#project-structure)
- [Tests](#tests)
- [Documentation](#documentation)
- [Credits and licenses](#credits-and-licenses)

## Why SINO Edge

Most document chat tools upload your files to someone else's server. SINO Edge keeps everything on your computer instead.

| | |
|---|---|
| 🔒 **Private** | Your files, questions and answers never leave the computer. The app opens no outside connections while you use it. |
| ✈️ **Works offline** | Once the model is downloaded, it works with Wi-Fi off, on a plane or anywhere else. |
| 📄 **Answers with sources** | Every answer lists the passages it used, with page numbers for a PDF and part numbers for Word and text files. |
| 🔗 **Keeps links** | If your CV or report has links, ask for them and they come back clickable. |
| 📚 **PDF, Word and text** | Import `.pdf`, `.docx`, `.txt` and `.md` files. |
| 🎤 **Ask with your voice** | Click the microphone and speak in English: your words appear in the box as you talk. Speech is turned into text on your computer (Whisper, 57 MB), never sent online. |
| ⚡ **Fast on a normal laptop** | The 4-bit model is about 1 GB and writes about 70 tokens (word pieces) per second on a laptop CPU. No graphics card needed. |
| 🌗 **Light and dark** | A clean interface in both themes. It greets you by name. |
| 🆓 **Free** | No account, no subscription, no tracking. |

## A look inside the app

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/screens/home.webp" />
        <img src="site/assets/screens/home-light.webp" alt="Home screen with a greeting, recent documents and this computer's stats" />
      </picture>
      <p align="center"><b>Home</b><br /><sub>Your recent documents and how fast the AI is running on this computer.</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/screens/library.webp" />
        <img src="site/assets/screens/library-light.webp" alt="Library screen listing imported documents" />
      </picture>
      <p align="center"><b>Library</b><br /><sub>Drop files in. Each one is read and indexed on your computer in seconds.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/screens/models.webp" />
        <img src="site/assets/screens/models-light.webp" alt="Models screen comparing the 4-bit and 8-bit versions" />
      </picture>
      <p align="center"><b>Models</b><br /><sub>Download, switch or delete the 4-bit and 8-bit versions of the model.</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/screens/performance.webp" />
        <img src="site/assets/screens/performance-light.webp" alt="Performance screen with response times and memory" />
      </picture>
      <p align="center"><b>Performance</b><br /><sub>Response time, writing speed and memory, measured live for every answer.</sub></p>
    </td>
  </tr>
</table>

## How it works

SINO Edge uses **RAG** (retrieval-augmented generation): it first finds the passages of your document that match the question, then asks the language model to answer **from those passages only**.

```mermaid
flowchart LR
    A["📄 Your file<br/>PDF · Word · text"] --> B["Read the text<br/>pages or parts"]
    B --> C["Cut into chunks<br/>500 characters, 100 overlap"]
    C --> D["Index<br/>MiniLM embeddings + BM25 keywords"]
    Q["❓ Your question"] --> E["Search<br/>top 3 chunks, merged by rank fusion"]
    D --> E
    E --> F["Qwen2.5-1.5B Q4_K_M<br/>llama.cpp, on the CPU"]
    F --> G["💬 Answer<br/>with sources and pages"]
```

1. **Quantization (done once, by us).** We converted the original `Qwen/Qwen2.5-1.5B-Instruct` model with llama.cpp: first to GGUF **F16** (16-bit), then to **Q8_0** (8-bit) and **Q4_K_M** (4-bit). We used no ready-made quantized files. The models are hosted at [huggingface.co/sidicksino/sino-edge-models](https://huggingface.co/sidicksino/sino-edge-models), and the app checks each download's SHA-256 checksum.
2. **Reading.** PDFs keep their real pages. Word files are read straight from their XML, so tables and links are kept. Text files work in any common encoding.
3. **Hybrid search.** Each chunk is embedded with **all-MiniLM-L6-v2** and also indexed for **BM25** keyword search. The two rankings are merged with reciprocal rank fusion, so a question finds both close meanings and exact words.
4. **Answer.** The three best passages, plus any links found in them, go to the 4-bit Qwen model. Its answer streams word by word, in Markdown, with the sources it used.

**The desktop app** is a [Tauri 2](https://tauri.app) window (Rust + React 19 + Tailwind CSS v4). It talks to a local [FastAPI](https://fastapi.tiangolo.com) engine on `127.0.0.1` that is protected by a token. The engine is packaged with PyInstaller and starts and stops with the app. The installers include no PyTorch: the embedding model also runs as a GGUF file through llama.cpp.

## Benchmark: 16-bit vs 8-bit vs 4-bit

The same 10 questions about the test PDF (*Attention Is All You Need*) were asked to each version, on the CPU only (Apple M1 Pro, 8 threads). Source: [`results.csv`](results.csv), made by [`scripts/benchmark.py`](scripts/benchmark.py).

| Model | File size | Memory (model) | Writing speed | First word | Avg. answer time | Accuracy | Right passage in top 3 |
|---|---:|---:|---:|---:|---:|---:|---:|
| F16 (16-bit) | 3.09 GB | 3,240 MB | 31.2 tok/s | 0.98 s | 1.54 s | 10/10 | 10/10 |
| Q8_0 (8-bit) | 1.65 GB | 2,041 MB | 55.9 tok/s | 1.02 s | 1.33 s | 10/10 | 10/10 |
| **Q4_K_M (4-bit)** | **0.99 GB** | **1,350 MB** | **69.6 tok/s** | 1.53 s | 1.78 s | **10/10** | **10/10** |

**In short:** the 4-bit model is **3× smaller** than the 16-bit one, uses **58% less memory** and writes **2.2× faster**, and it got every test question right. That's why the app uses it by default.

## Models and where they come from

We started from the original models on Hugging Face, converted them to GGUF and quantized Qwen ourselves with [llama.cpp](https://github.com/ggml-org/llama.cpp). Our files are published at **[huggingface.co/sidicksino/sino-edge-models](https://huggingface.co/sidicksino/sino-edge-models)**. The app downloads them from there once, checks each file's SHA-256 checksum, and then works offline.

| Model | Role | Original (source) | Our file (direct download) | Size |
|---|---|---|---|---:|
| Qwen2.5-1.5B-Instruct, **4-bit Q4_K_M** (default) | Writes the answers | [Qwen/Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) (Alibaba, Apache 2.0) | [qwen2.5-1.5b-instruct-q4_k_m.gguf](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf) | 0.99 GB |
| Qwen2.5-1.5B-Instruct, **8-bit Q8_0** | Writes the answers (optional) | same as above | [qwen2.5-1.5b-instruct-q8_0.gguf](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/qwen2.5-1.5b-instruct-q8_0.gguf) | 1.65 GB |
| all-MiniLM-L6-v2, **GGUF F32** | Meaning search (embeddings) | [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0) | [all-minilm-l6-v2-f32.gguf](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/all-minilm-l6-v2-f32.gguf) | 91 MB |
| Whisper base.en, **ggml Q5_1** | Voice questions (speech to text, optional) | [openai/whisper-base.en](https://huggingface.co/openai/whisper-base.en) (MIT), converted by [whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) | [ggml-base.en-q5_1.bin](https://huggingface.co/sidicksino/sino-edge-models/resolve/main/ggml-base.en-q5_1.bin) | 57 MB |

The 16-bit F16 file (3.09 GB) is not published: it had the same accuracy as 4-bit at 3× the size. On a Mac the downloaded models are kept in `~/Library/Application Support/SINO Edge/models/`.

## Install

| | Download | Notes |
|---|---|---|
| <img src="https://img.shields.io/badge/-macOS-111318?logo=apple" alt="" /> | [SINO-Edge-macOS-arm64.dmg](https://github.com/sidicksino/edge-nlp-assistant/releases/latest/download/SINO-Edge-macOS-arm64.dmg) | Apple Silicon (M1 or newer), about 43 MB |
| <img src="https://img.shields.io/badge/-Windows-13a8b3?logo=windows" alt="" /> | [SINO-Edge-Windows-x64-setup.exe](https://github.com/sidicksino/edge-nlp-assistant/releases/latest/download/SINO-Edge-Windows-x64-setup.exe) | Windows 10 or 11, 64-bit, about 29 MB |

On first launch the app asks what to call you. It then downloads the AI model once (about 1 GB). After that, everything works offline.

> [!NOTE]
> The installers are not code-signed yet.
> - **macOS:** right-click the app, choose **Open**, then click **Open** again.
> - **Windows:** in the SmartScreen window, click **More info**, then **Run anyway**.

## Run from source

<details>
<summary><b>Course dashboard (Streamlit)</b></summary>

<br />

You need Python 3.12, CMake and the model files in `models/`. See [docs/SETUP.md](docs/SETUP.md) for how to build llama.cpp and quantize the model.

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
streamlit run app.py
```

The dashboard has three tabs: **Chat** (ask a PDF, see the 3 sources and their scores), **Compare models** (size, memory, speed and accuracy of F16, Q8_0 and Q4_K_M) and **Live stats**.

</details>

<details>
<summary><b>Desktop app (Tauri)</b></summary>

<br />

You need Node.js 20+, Rust, and the Python environment above.

```bash
cd desktop
npm install
npm run tauri dev
```

To build the engine and the installer:

```bash
.venv/bin/python packaging/build_backend.py
cd desktop && npm run tauri build
```

The release installers are built by GitHub Actions ([`release.yml`](.github/workflows/release.yml)) whenever a `v*` tag is pushed.

</details>

## Project structure

```text
edge-nlp-assistant/
├── sino_edge/        Core RAG library: reading, chunking, hybrid search, the LLM
├── backend/          Local FastAPI engine for the desktop app (documents, models, answers)
├── desktop/          Tauri 2 + React desktop app
├── app.py            Course dashboard (Streamlit)
├── scripts/          Benchmark and test scripts
├── packaging/        PyInstaller build of the engine, model hosting files
├── site/             Landing page (sino-edge.vercel.app)
├── docs/             Project documentation
└── results.csv       Benchmark results for the three model versions
```

## Tests

Every script runs on its own. Each one prints PASS or FAIL for every check.

| Script | What it checks | Last result |
|---|---|---|
| `scripts/test_api.py` | The desktop engine end to end: import, index, ask, delete, models, security token | 44/44 |
| `scripts/test_documents.py` | Word and text reading: links, tables, accents, encodings, long files | 21/21 |
| `scripts/test_answers.py` | Answer quality: links given, greetings, questions the document can't answer | 24/24 |
| `scripts/test_offline.py` | Answers with the network blocked | ✅ |
| `scripts/benchmark.py` | Speed, memory and accuracy of F16, Q8_0, Q4_K_M | [`results.csv`](results.csv) |

```bash
.venv/bin/python scripts/test_api.py
```

## Documentation

| Doc | Contents |
|---|---|
| [**Final report**](docs/FINAL_REPORT.md) | Purpose, method, results, limits and future work |
| [Presentation (PowerPoint)](presentation/SINO_Edge_Presentation.pptx) | The 12-slide deck with speaker notes; rebuild with `cd presentation && npm install && node build_deck.js` |
| [Demo script](docs/DEMO_SCRIPT.md) | Backup video shots, the 8-minute presentation, teacher questions |
| [Project overview](docs/PROJECT_OVERVIEW.md) | Goals, requirements and deliverables |
| [Architecture](docs/ARCHITECTURE.md) | Components, data flow, offline vs cloud |
| [Desktop plan](docs/DESKTOP_PLAN.md) | How the desktop app was built, phase by phase |
| [Tech stack](docs/TECH_STACK.md) | Models, tools and their roles |
| [Decisions](docs/DECISIONS.md) | Choices made and the alternatives considered |
| [Setup](docs/SETUP.md) | Environment, quantization and run instructions |
| [Command log](command_run.md) | Every command run and its result |

## Credits and licenses

*NLP Individual Project #26: "On-Device Quantized Edge NLP Assistant", by Sidick ([@sidicksino](https://github.com/sidicksino)).*

- [Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) by Alibaba Cloud: Apache 2.0
- [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2): Apache 2.0
- [llama.cpp](https://github.com/ggml-org/llama.cpp): MIT
- Fonts: [Geist](https://vercel.com/font) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/), SIL Open Font License

<div align="center">
<br />
<sub>Made to run on the edge 🌍 · <a href="https://sino-edge.vercel.app">sino-edge.vercel.app</a></sub>
</div>
