# SINO Edge Desktop — Plan

An installable desktop app for macOS and Windows, built **on top of** the existing
project. The Streamlit app, the scripts and the course work stay unchanged.

Status: Phase 1 done (2026-12-03). Decisions: [DECISIONS.md](DECISIONS.md) D-23.

## 1. What already exists (reused, not rewritten)

| Part | File | Reused as |
|---|---|---|
| PDF reading + 500/100 chunking | `sino_edge/document.py` | as is |
| Hybrid search (MiniLM + BM25) | `sino_edge/retrieval.py` | as is; the embedder is swappable |
| Qwen2.5-1.5B GGUF loading + streaming | `sino_edge/llm.py` | as is |
| Prompt + answer pipeline | `sino_edge/rag.py` | as is |
| Settings | `sino_edge/config.py` | as is; paths become per-user folders |
| Our GGUF models (Q4_K_M, Q8_0) | `models/` | shipped as downloads |

Note: the ChatGPT prompt said the project has FastAPI, BGE-M3 and FAISS. It does
not. BGE-M3 was excluded on purpose (project rule), and NumPy + BM25 search
already scores 100% / 90% on our tests, so FAISS would add size without benefit.

## 2. Architecture

```
SINO Edge.app / SINO Edge.exe   (Tauri 2: Rust shell + system web view)
│   React + TypeScript + Tailwind + shadcn/ui  — the new interface
│
│   starts on launch, stops on exit ───────────────┐
│   HTTP + streaming on 127.0.0.1 only,            │
│   random free port, secret token per launch      ▼
└──────────────────────────────►  sino-backend  (Python, PyInstaller "sidecar")
                                   FastAPI  (new, thin layer)
                                   └── sino_edge/  (existing code)
                                       ├── document.py   PDF → chunks
                                       ├── retrieval.py  MiniLM (GGUF) + BM25
                                       ├── llm.py        Qwen GGUF via llama.cpp
                                       └── rag.py        prompt → answer
                                   SQLite: documents, conversations, settings
                                   one .npy file of embeddings per document
```

Per-user data folder (not inside the app):
macOS `~/Library/Application Support/SINO Edge/`, Windows `%APPDATA%\SINO Edge\`
→ `models/`, `documents/`, `index/`, `sino.db`, `logs/`.

Cloud (AWS or Azure, decided in Phase 11): a **static** website + file storage for
the installers, the model files and the updater file `latest.json`. No server, no
LLM and no user documents in the cloud.

## 3. Key decisions in simple words

1. **Tauri, not Electron.** Tauri uses the browser engine already in the OS, so the
   app is small and uses much less RAM.
2. **A thin FastAPI layer, not a new backend.** It only turns the existing
   functions into web requests the interface can call.
3. **No PyTorch in the installer** (it is 619 MB). The desktop app runs the
   **same MiniLM model** through llama.cpp, which we already ship for Qwen.
   PyTorch stays on the development Mac for Streamlit and the scripts.
   Test (2026-12-03): MiniLM converted to GGUF (f32, 91 MB) gives **identical**
   embeddings (cosine 1.0000 on all 99 chunks) and identical search results
   (100% / 90%). Cost: indexing the 15-page PDF takes 1.8 s instead of 0.5 s
   (once per document, in the background); a question takes 3 ms; ~220 MB RAM.
4. **Models are downloaded on first launch**, not inside the installer: Q4_K_M
   (0.99 GB, default) and optional Q8_0 (1.65 GB). F16 (3.1 GB) is not offered.
   After that, everything works offline.
5. **Local API safety:** listens on 127.0.0.1 only, picks a free port (no port
   conflicts), and every request needs a secret token created at each launch.
6. **Builds:** macOS on this Mac; Windows with GitHub Actions (Windows runner),
   tested by Sidick on a Windows PC. Unsigned for now (one-time security warning),
   ready to sign later.

## 4. Phases (two per push, each tested before hand-over)

| # | Phase | Done when |
|---|---|---|
| 1 | Inspect project, architecture, embedding test | ✅ this document + D-23 |
| 2 | Tauri + React + TS foundation in `desktop/` | ✅ window opens with `npm run tauri dev` (2026-12-03) |
| 3 | Interface design: navigation, 6 screens with sample data, dark/light | ✅ 6 screens tested, dark + light, build passes (2026-12-03) |
| 4 | FastAPI layer over `sino_edge/` | ✅ `scripts/test_api.py` 21/21; benchmark 10/10 and 9/10 through it (2026-12-03) |
| 5 | Backend starts/stops with the app | ✅ starts with `tauri dev`; gone 1 s after even a forced kill (2026-12-03). Packaged backend: Phase 10 |
| 6 | Screens connected to real AI | ✅ streamed answers + sources + timings, saved chats, Stop (2026-12-03) |
| 7 | Document library + model manager | ✅ import/delete PDFs, download/cancel/switch/delete models; `test_api.py` 39/39 (2026-12-03). Download host: Phase 11 |
| 8 | Offline test | ✅ `scripts/test_offline.py` 15/15: full flow with the internet blocked, 10/10 answers, 0 internet attempts, only 127.0.0.1 connections (2026-12-03). Wi-Fi-off run in the window: by Sidick |
| 9 | Performance monitor + tuning | ✅ live memory + CPU charts, model load, first word, writing speed, search time, recent answers; model loads at start; threads fit the CPU (2026-12-03) |
| 10 | Packaging: DMG (Mac) + installer (Windows, via CI) | ✅ (2026-12-03) macOS: engine 107 MB, starts in 0.4 s; DMG 43 MB, installs and runs, engine stops with the app. CI: v0.1.0 published with both installers (DMG 43.1 MB, Windows 28.7 MB; macOS job on macos-15). Windows: installed from the landing page on Sidick's PC, answers offline |
| 11 | Download website + model hosting + updates | ✅ (2026-12-03) site live at https://sino-edge.vercel.app with direct Mac/Windows downloads; models on Hugging Face with sha256 check; "Check for updates" in Settings; v0.1.0 released |
| 12 | Smarter answers (after the Windows test) | ✅ code + tests (2026-12-03): app prompt with examples, PDF links passed to the model, "not in this document" replies that suggest a question, Markdown answers with clickable links; greetings and small talk answered on their own (no search, never playing the author); `scripts/test_answers.py` 18/18. Ships as v0.1.1 |
| 13 | Word + text files, name greeting, new hero | ✅ code + tests (2026-12-03): .docx/.txt/.md import cited by "part"; `test_documents.py` 21/21, `test_api.py` 44/44, `test_answers.py` 24/24; first-launch name for the Home greeting (editable in Settings); Aurora glass hero on the site. Ships as v0.1.2. Images (OCR) later |
| 14 | Fix: stuck on "Starting AI engine…" | ✅ code (2026-12-03): llama.cpp silenced stdout while loading models at start, swallowing the ready line; it now uses a private copy of stdout. The window also re-asks every 0.5 s. `test_api.py` 44/44, `tsc` OK. Ships as v0.1.3 |
| 15 | Voice questions (speech to text, offline) | ✅ code (2026-12-09), released as **v0.2.0** (2026-12-09): 🎤 in the question box records the microphone, the local engine turns it into text with Whisper base.en Q5_1 (57 MB, whisper.cpp via pywhispercpp, CPU, no PyTorch, ~0.25 s per question), and the words appear in the box **live while you speak** (re-read about once a second), then once more from the whole recording when you stop; check, then send. The voice helper is preloaded with the app when the voice model is installed. Whisper runs in its own helper process (two ggml libraries must not meet on Windows). Optional model on the Models screen. `test_api.py` 52/52, packaged build smoke test incl. voice, `tsc` OK |
| 16 | Website "How it works" page for the presentation | ✅ code (2026-12-10): `site/how-it-works.html`, the slide explanations as a web page (problem, quantization, RAG + hybrid search, results charts, app architecture incl. voice, demo steps, limits); linked from the home page menu. Checked light/dark, no console errors |
| 17 | PowerPoint (.pptx) import | ✅ code (2026-12-10), ships as **v0.2.1**: one text per slide (text, tables, chart numbers, speaker notes), answers cite "slide N"; no new package. `test_documents.py` 30/30, `test_api.py` 55/55, `tsc` OK, cargo release build OK |
| 18 | Fix: microphone in the installed Mac app | ✅ code (2026-12-10), ships as **v0.2.2**: the hardened runtime needs the `com.apple.security.device.audio-input` entitlement (`Entitlements.plist`); without it macOS never asked and the app was missing from the Microphone list. Built app checked with `codesign` |

## 4b. Distribution (decided 2026-12-03)

| What | Where |
|---|---|
| Landing page | `site/` → **Vercel** (download buttons for Mac and Windows) |
| Installers | **GitHub Releases**, built by `.github/workflows/release.yml` when a `v*` tag is pushed. Fixed names `SINO-Edge-macOS-arm64.dmg` and `SINO-Edge-Windows-x64-setup.exe`, so the site links to `releases/latest/download/<file>` |
| Models | **Hugging Face** `sidicksino/sino-edge-models` (`backend/paths.py` `MODEL_SOURCE`); each download checked with sha256 |
| Updates | Settings → "Check for updates" asks GitHub for the newest version (only when clicked) and links to the site |

## 5. Known risks

| Risk | Plan |
|---|---|
| llama-cpp-python must be compiled on Windows | build in GitHub Actions with MSVC; CPU-only build |
| PyInstaller + llama.cpp native libraries | test the frozen backend on its own before bundling |
| Unsigned apps show warnings | document the one-time "Open anyway" steps on the website |
| Mac build is ARM only | add an Intel build in CI later if needed |
| Course Steps 19–22 still open | done after the desktop app (Sidick's choice, 2026-12-03) |
