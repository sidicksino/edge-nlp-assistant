# SINO Edge: demo and presentation script

There are two parts:

- **A.** The backup video, recorded once before the presentation.
- **B.** The 8-minute presentation, which uses the guide's order.

The numbers come from `results.csv` and [FINAL_REPORT.md](FINAL_REPORT.md).

---

## A. Backup video (about 2 minutes)

This is your safety net if the internet, the projector or the live demo fails. The first video was full screen, so the Wi-Fi icon didn't show. This one must show **Wi-Fi off** and a **PDF being uploaded**.

**Before recording**
- Close other apps so the speed numbers are good.
- Have a second PDF ready on the Desktop (for example a lecture note) besides `my_document.pdf`.
- Open the **SINO Edge desktop app** with the 4-bit model already downloaded (Models screen shows it installed).
- App window **not** full screen, so the menu bar with the Wi-Fi icon stays visible.
- Record with **Cmd + Shift + 5** → "Record Entire Screen".

**Shots**

| # | Time | Do this | Say (or add as a caption) |
|---|---|---|---|
| 1 | 0:00 | Click the Wi-Fi icon in the menu bar and turn Wi-Fi **off**. Leave the menu open for 2 seconds. | "Wi-Fi is off. No internet at all." |
| 2 | 0:10 | Sidebar shows **Ready · works offline**; open **Models** to show **Qwen2.5-1.5B Q4_K_M** installed. | "This is my own 4-bit model, under 1 GB, running on the CPU." |
| 3 | 0:20 | **Documents** → import your second PDF. Wait for **Ready**. | "I upload a PDF. It is read, cut into chunks and indexed on this laptop." |
| 4 | 0:35 | Ask a question whose answer you know is in that PDF. | |
| 5 | 0:45 | Show the answer, the **response time**, and open **Sources used** (page and score). | "The answer comes with the exact pages it used, so I can check it." |
| 6 | 1:05 | Ask something not in the PDF: *"Who won the 2022 World Cup?"* | "When the answer is not in the document, it says so instead of inventing." |
| 7 | 1:20 | **Performance** screen: memory, first word, writing speed and the recent answers. | "Every answer is measured live on this laptop." |
| 8 | 1:35 | *(Optional)* Show slide 5 of the deck. | "3× smaller, 2.4× less memory, 2.2× faster, same accuracy." |
| 9 | 1:45 | *(Optional)* Mention the website. | "Anyone can download it free for Mac and Windows." |
| 10 | 2:00 | Turn Wi-Fi back on. Stop recording. | |

Save the video to the Desktop and put a copy on a USB stick. Don't push it to GitHub: it's too big, and it isn't code.

---

## B. Presentation (about 8 minutes)

### 1. Problem (1 min)
> "Big AI models like ChatGPT need powerful servers, money and an internet connection. Many people and many places don't have that. And every document you send goes to a company."

### 2. Idea: quantization (1 min)
> "I took a small but capable model, Qwen2.5 with 1.5 billion parameters, and **quantized it myself** with llama.cpp. Quantization stores each number with fewer bits: 16 → 8 → 4. The file went from **3.09 GB to 0.99 GB**."

Show the table: F16 3.09 GB → Q8_0 1.65 GB → Q4_K_M 0.99 GB.

### 3. How it works: RAG (2 min)
Draw or show the flow:

```
PDF → chunks (500 characters) → embeddings (MiniLM) + keywords (BM25)
question → top 3 chunks → 4-bit Qwen on the CPU → answer + sources
```

> "A small model can't remember a whole document, so first I **search** the PDF for the 3 most useful passages and give only those to the model. I improved the search: the guide uses meaning only (MiniLM). I added keyword search (BM25), and accuracy went from **60% to 100%** for the 4-bit model."

### 4. Proof: the numbers (2 min)
Show **slide 5** of the deck ([SINO_Edge_Presentation.pptx](../presentation/SINO_Edge_Presentation.pptx)).

| | 16-bit | 8-bit | **4-bit** |
|---|---:|---:|---:|
| File | 3.09 GB | 1.65 GB | **0.99 GB** |
| Memory | 3,240 MB | 2,041 MB | **1,350 MB** |
| Writing speed | 31 tok/s | 56 tok/s | **70 tok/s** |
| Accuracy | 100% | 100% | **100%** |

> "The 4-bit model is 3 times smaller, uses less than half the memory, writes twice as fast, and got every test question right."

### 5. Live demo (2 min)
- Turn Wi-Fi **off** where everyone can see it.
- Upload a PDF, ask a question, open **Sources used**.
- Ask one question that isn't in the PDF.
- **If anything fails:** play the backup video (part A).

### 6. Deployment (30 s)
- Show the cloud link `http://PUBLIC_IP:8501` and the console screenshot with the machine running. *(After Step 22.)*
- Show the desktop app and the website **sino-edge.vercel.app**: "Anyone can install it on Mac or Windows."

> "The cloud version is online by nature. The offline claim is the laptop."

### 7. Limits (30 s)
> "A small model can still make mistakes, and that's why it shows its sources. 4-bit lost one answer in ten with the weaker search and none with the better one. The PDF must contain real text: scanned pages need OCR, which is future work. My test set is small: 20 questions on one paper."

---

## C. Teacher questions: short answers

| Question | Answer |
|---|---|
| What is quantization? | Storing the model's numbers with fewer bits (4 instead of 16), so it is smaller and faster, with a small loss of quality. |
| Why not use ChatGPT? | It needs internet and sends the documents to a company. Mine is private, free and works offline. |
| What is RAG and why use it? | It finds the useful parts of the document and gives them to the model. A small model can't hold the whole document, so it needs the text in front of it. |
| What do you lose with 4-bit? | With simple search, one answer in ten (a wrong BLEU score). With hybrid search, nothing on my 20 questions. |
| How do you measure accuracy? | 10 questions, each with a keyword a correct answer must contain, plus 10 held-out questions written before any change. |
| What did you do yourself? | I downloaded the original 16-bit model, converted it to GGUF and quantized it to 8-bit and 4-bit with llama.cpp. No ready-made quantized files. I also added the hybrid search and built the dashboard and the desktop app. |
| What is GGUF? | A model file format made for running models on normal computers with llama.cpp. |
| Why is the first word not faster with 4-bit? | Reading the prompt is limited by computation, not memory, and unpacking 4-bit numbers costs a little. Writing is limited by memory, so 4-bit writes 2.2× faster. |
| Why is Q4_K_M 5.08 bits, not 4? | It keeps a few sensitive layers at 6 bits and stores a scale for each block of weights. |
| What would you improve? | A bigger test set, other models (Llama 3.2 1B), a better quality score, OCR, and a mobile version. |

---

## D. Checklist for the day

- [ ] Laptop charged. Desktop app tested offline the morning of the presentation.
- [ ] The deck `presentation/SINO_Edge_Presentation.pptx` open in PowerPoint (speaker notes have what to say).
- [ ] `my_document.pdf` and a second PDF on the Desktop.
- [ ] Backup video on the laptop **and** on a USB stick.
- [ ] Cloud machine running and the link tested. Stop it after the presentation.
- [ ] Desktop app installed, with the 4-bit model downloaded.
- [ ] [FINAL_REPORT.md](FINAL_REPORT.md) exported to PDF if the teacher wants a file.
