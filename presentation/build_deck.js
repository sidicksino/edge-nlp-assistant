// Builds SINO_Edge_Presentation.pptx: the 8-minute course presentation.
//
//   cd presentation && npm install && node build_deck.js
//
// Numbers come from ../results.csv and ../experiments.csv (see docs/FINAL_REPORT.md).
// Screenshots are the real desktop app (assets/, converted from site/assets/screens).

const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sharp = require("sharp");
const lu = require("react-icons/lu");

const SKILL = process.env.PPTX_SKILL || "";
const { applyTheme } = require(SKILL ? path.join(SKILL, "scripts/apply_theme.js") : "./apply_theme.js");

const OUT = path.join(__dirname, "SINO_Edge_Presentation.pptx");
const A = (f) => path.join(__dirname, "assets", f);

// ---------- Theme: SINO Edge brand colors ----------
const THEME = {
  name: "SINO Edge",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "111318", lt1: "FFFFFF", dk2: "4A4F5C", lt2: "F4F4F7",
    accent1: "6D55F2", // violet (main)
    accent2: "13A8B3", // cyan
    accent3: "E9A23B", // amber
    accent4: "1F9D58", // green (good / offline)
    accent5: "B8BCC6", // grey (baseline bars)
    accent6: "A29BFF", // light violet (on dark)
    hlink: "6D55F2", folHlink: "5B47E0",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
pres.title = "SINO Edge: On-Device Quantized Edge NLP Assistant";
pres.author = "Sidick";
pres.subject = "NLP Individual Project #26";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;

const W = 13.333, M = 0.6, CW = W - 2 * M;

// ---------- Icons (Lucide via react-icons), rendered to PNG ----------
async function icon(name, hex, size = 256) {
  const Icon = lu[name];
  if (!Icon) throw new Error(`Icon not found in react-icons/lu: ${name}`);
  const svg = renderToStaticMarkup(React.createElement(Icon, { size, color: "#" + hex, strokeWidth: 2 }));
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}

// ---------- Layouts ----------
const footer = (color) => [
  { text: { text: "SINO Edge · Project #26", options: { x: M, y: 6.95, w: 5, h: 0.3, fontSize: 10, color, margin: 0 } } },
];
pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: HEX.dk1 },
  objects: [],
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: HEX.lt1 },
  margin: [0.4, M, 0.6, M],
  objects: [
    ...footer(HEX.dk2),
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.4, w: CW, h: 0.85, fontSize: 34, bold: true, color: C.text1, valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: W - M - 0.6, y: 6.95, w: 0.6, h: 0.3, fontSize: 10, color: HEX.dk2, align: "right" },
});
pres.defineSlideMaster({
  title: "CONTENT_DARK",
  background: { color: HEX.dk1 },
  objects: [
    ...footer("9BA0AD"),
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.4, w: CW, h: 0.85, fontSize: 34, bold: true, color: C.background1, valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: W - M - 0.6, y: 6.95, w: 0.6, h: 0.3, fontSize: 10, color: "9BA0AD", align: "right" },
});

// ---------- Helpers ----------
const shadow = () => ({ type: "outer", color: "1E223C", opacity: 0.12, blur: 12, offset: 3, angle: 90 });
function card(slide, x, y, w, h, opts = {}) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.14,
    fill: opts.fill || { color: C.background1 },
    line: opts.line || { color: "E4E5EA", width: 0.75 },
    shadow: opts.noShadow ? undefined : shadow(),
    objectName: opts.name || "Card",
  });
}
async function iconBadge(slide, name, x, y, d, color, hex) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color, transparency: 86 }, line: { type: "none" }, objectName: `Badge ${name}` });
  const p = d * 0.25;
  slide.addImage({ data: await icon(name, hex), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: "" });
}
function text(slide, t, o) {
  slide.addText(t, { isTextBox: true, margin: 0, valign: "top", fontSize: 15, color: C.text2, ...o });
}
function picture(slide, file, x, y, w, h, alt) {
  card(slide, x - 0.05, y - 0.05, w + 0.1, h + 0.1, { name: "Screenshot frame" });
  slide.addImage({ path: A(file), x, y, w, h, altText: alt });
}
const chartText = {
  catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt", titleFontFace: "+mn-lt", legendFontFace: "+mn-lt",
  catAxisLabelColor: "4A4F5C", valAxisLabelColor: "4A4F5C", dataLabelColor: "111318", titleColor: "111318",
  catAxisLabelFontSize: 12, dataLabelFontSize: 12, titleFontSize: 14, legendFontSize: 12,
};
const BAR3 = [HEX.accent5, HEX.accent2, HEX.accent1]; // F16 grey, Q8_0 cyan, Q4_K_M violet
const MODELS = ["F16", "Q8_0", "Q4_K_M"];

(async () => {
  // ===== 1. Title =====
  pres.addSection({ title: "Introduction" });
  let s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "Introduction" });
  s.addImage({ path: A("icon.png"), x: M, y: 1.3, w: 0.95, h: 0.95, altText: "SINO Edge logo" });
  text(s, "SINO Edge", { x: M, y: 2.45, w: 6, h: 1.0, fontSize: 54, bold: true, color: C.background1, fontFace: THEME.headFontFace });
  text(s, "An on-device quantized edge NLP assistant", { x: M, y: 3.5, w: 5.8, h: 0.5, fontSize: 22, color: "D7D9E0" });
  text(s, "Chat with your documents. Nothing leaves your computer.", { x: M, y: 4.15, w: 5.6, h: 0.8, fontSize: 18, italic: true, color: C.accent6 });
  text(s, "NLP Individual Project #26 · Sidick · December 2026", { x: M, y: 6.3, w: 6, h: 0.35, fontSize: 12, color: "9BA0AD" });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 6.55, y: 1.55, w: 6.3, h: 4.06, rectRadius: 0.12, fill: { color: "1D2028" }, line: { color: "343844", width: 1 }, objectName: "Screenshot frame" });
  s.addImage({ path: A("workspace.png"), x: 6.6, y: 1.6, w: 6.2, h: 3.875, altText: "SINO Edge desktop app answering a question with its sources" });
  s.addNotes("30-second pitch: Big AI models need servers and internet. I took a small language model, quantized it myself to make it about three times smaller, and built an app that answers questions about your documents on a normal laptop, with no internet.");

  // ===== 2. Problem =====
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Introduction" });
  s.addText("Big AI needs servers, money and internet", { placeholder: "title" });
  const problems = [
    ["LuServer", "Expensive servers", "Large models run on GPU servers that cost money every hour.", C.accent1, HEX.accent1],
    ["LuWifiOff", "No internet, no AI", "Cloud assistants stop working on a weak or missing connection.", C.accent2, HEX.accent2],
    ["LuShieldAlert", "Your files leave you", "Every document you ask about is sent to a company's computers.", C.accent3, HEX.accent3],
  ];
  const pw = (CW - 2 * 0.4) / 3;
  for (let i = 0; i < 3; i++) {
    const [ic, h, b, col, hex] = problems[i];
    const x = M + i * (pw + 0.4), y = 1.65;
    card(s, x, y, pw, 3.1, { name: `Problem ${i + 1}` });
    await iconBadge(s, ic, x + 0.4, y + 0.4, 0.9, col, hex);
    text(s, h, { x: x + 0.4, y: y + 1.5, w: pw - 0.8, h: 0.45, fontSize: 20, bold: true, color: C.text1 });
    text(s, b, { x: x + 0.4, y: y + 2.0, w: pw - 0.8, h: 0.9, fontSize: 15 });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: M, y: 5.2, w: CW, h: 1.1, rectRadius: 0.14, fill: { color: C.accent1, transparency: 90 }, line: { type: "none" }, objectName: "Goal" });
  text(s, [
    { text: "Goal  ", options: { bold: true, color: C.accent1 } },
    { text: "a private document assistant that runs on an ordinary laptop, offline, for free.", options: { color: C.text1 } },
  ], { x: M + 0.4, y: 5.2, w: CW - 0.8, h: 1.1, fontSize: 20, valign: "middle" });
  s.addNotes("Problem (1 min). Big models like ChatGPT need powerful servers, money and a connection. Many people and places do not have that, and every document you send goes to a company. My goal: a private assistant that runs on a normal laptop with no internet.");

  // ===== 3. Quantization =====
  pres.addSection({ title: "Method" });
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Method" });
  s.addText("I shrank the model myself: 16 → 8 → 4 bits", { placeholder: "title" });
  card(s, M, 1.55, 7.3, 4.95, { name: "Size chart card" });
  s.addChart(pres.charts.BAR, [{ name: "File size (GB)", labels: ["F16 · 16-bit", "Q8_0 · 8-bit", "Q4_K_M · 4-bit"], values: [3.09, 1.65, 0.99] }], {
    x: M + 0.25, y: 1.7, w: 6.8, h: 4.65, barDir: "bar", chartColors: BAR3, barGapWidthPct: 45,
    showTitle: true, title: "Model file size (GB)", showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00 \"GB\"",
    valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false, catAxisOrientation: "maxMin",
    valAxisMaxVal: 3.6, valAxisMinVal: 0, ...chartText, catAxisLabelFontSize: 14,
  });
  const rx = M + 7.75, rw = CW - 7.75;
  text(s, "3.1×", { x: rx, y: 1.55, w: rw, h: 1.0, fontSize: 66, bold: true, color: C.accent1 });
  text(s, "smaller file, quantized with llama.cpp", { x: rx, y: 2.55, w: rw, h: 0.4, fontSize: 16, color: C.text2 });
  const steps = [
    ["1", "Download the original", "Qwen2.5-1.5B-Instruct, 3.09 GB"],
    ["2", "Convert to GGUF", "convert_hf_to_gguf.py → F16"],
    ["3", "Quantize", "llama-quantize → Q8_0 and Q4_K_M"],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 3.3 + i * 0.95;
    s.addShape(pres.shapes.OVAL, { x: rx, y, w: 0.5, h: 0.5, fill: { color: C.accent1 }, line: { type: "none" }, objectName: `Step ${i + 1}` });
    text(s, steps[i][0], { x: rx, y, w: 0.5, h: 0.5, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle" });
    text(s, steps[i][1], { x: rx + 0.7, y: y - 0.04, w: rw - 0.7, h: 0.32, fontSize: 16, bold: true, color: C.text1 });
    text(s, steps[i][2], { x: rx + 0.7, y: y + 0.3, w: rw - 0.7, h: 0.3, fontSize: 13 });
  }
  text(s, "No ready-made quantized files were used.", { x: rx, y: 6.15, w: rw, h: 0.35, fontSize: 14, italic: true, color: C.text2 });
  s.addNotes("Idea (1 min). Quantization stores each model number with fewer bits: 16, then 8, then 4. I downloaded the original Qwen2.5 1.5B model, converted it to GGUF with llama.cpp and quantized it myself. 3.09 GB became 0.99 GB. Q4_K_M averages 5.08 bits because a few sensitive layers stay at 6 bits.");

  // ===== 4. RAG =====
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Method" });
  s.addText("How it answers: search first, then write", { placeholder: "title" });
  const flow = [
    ["LuFileText", "Your file", "PDF, Word or text"],
    ["LuScissors", "Chunks", "500 characters, 100 overlap"],
    ["LuDatabase", "Index", "MiniLM meaning + BM25 keywords"],
    ["LuSearch", "Top 3", "best passages for the question"],
    ["LuCpu", "Qwen 4-bit", "llama.cpp, CPU only"],
    ["LuMessageSquareText", "Answer", "with sources and pages"],
  ];
  const gap = 0.32, fw = (CW - 5 * gap) / 6, fy = 1.75, fh = 2.35;
  for (let i = 0; i < flow.length; i++) {
    const [ic, h, b] = flow[i];
    const x = M + i * (fw + gap);
    const last = i === flow.length - 1;
    card(s, x, fy, fw, fh, { name: `Flow ${i + 1}`, fill: last ? { color: C.accent1 } : undefined, line: last ? { type: "none" } : undefined });
    const ix = x + (fw - 0.75) / 2;
    if (last) s.addImage({ data: await icon(ic, "FFFFFF"), x: ix + 0.14, y: fy + 0.39, w: 0.47, h: 0.47, altText: "" });
    else await iconBadge(s, ic, ix, fy + 0.25, 0.75, C.accent1, HEX.accent1);
    text(s, h, { x: x + 0.12, y: fy + 1.15, w: fw - 0.24, h: 0.4, fontSize: 17, bold: true, align: "center", color: last ? C.background1 : C.text1 });
    text(s, b, { x: x + 0.12, y: fy + 1.55, w: fw - 0.24, h: 0.7, fontSize: 13, align: "center", color: last ? C.background1 : C.text2 });
    if (!last) s.addShape(pres.shapes.CHEVRON, { x: x + fw + 0.08, y: fy + fh / 2 - 0.12, w: 0.16, h: 0.24, fill: { color: C.accent5 }, line: { type: "none" }, objectName: "Arrow" });
  }
  const bw = (CW - 0.4) / 2, by = 4.55, bh = 1.75;
  card(s, M, by, bw, bh, { name: "Why RAG", fill: { color: C.background2 }, line: { type: "none" }, noShadow: true });
  text(s, "Why RAG?", { x: M + 0.35, y: by + 0.3, w: bw - 0.7, h: 0.4, fontSize: 18, bold: true, color: C.text1 });
  text(s, "A small model can't remember a whole document. It needs the right text in front of it, and it shows the user where the answer came from.", { x: M + 0.35, y: by + 0.75, w: bw - 0.7, h: 0.9, fontSize: 15 });
  card(s, M + bw + 0.4, by, bw, bh, { name: "My improvement", fill: { color: C.accent1, transparency: 90 }, line: { type: "none" }, noShadow: true });
  text(s, "My improvement: hybrid search", { x: M + bw + 0.75, y: by + 0.3, w: bw - 0.7, h: 0.4, fontSize: 18, bold: true, color: C.accent1 });
  text(s, "The guide searches by meaning only (MiniLM). I added BM25 keyword search and merged the two rankings, so exact words like \"Adam\" or \"2048\" are found too.", { x: M + bw + 0.75, y: by + 0.75, w: bw - 0.7, h: 0.9, fontSize: 15, color: C.text1 });
  s.addNotes("How it works (2 min). A small model cannot hold a whole document, so first I search it. The file is cut into 500-character chunks; each chunk gets a MiniLM meaning vector and a BM25 keyword index. The 3 best chunks go to the 4-bit Qwen model on the CPU, which writes the answer with its sources.");

  // ===== 5. Proof =====
  pres.addSection({ title: "Results" });
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Results" });
  s.addText("4-bit: 3× smaller, 2× faster, same accuracy", { placeholder: "title" });
  const charts = [
    ["3.1×", "smaller file", "File size (GB)", [3.09, 1.65, 0.99], "0.00"],
    ["2.4×", "less memory", "Model memory (MB)", [3240, 2041, 1350], "#,##0"],
    ["2.2×", "faster writing", "Writing speed (tokens/s)", [31.2, 55.9, 69.6], "0.0"],
    ["10/10", "correct, like 16-bit", "Accuracy (% of 10)", [100, 100, 100], "0"],
  ];
  const cg = 0.3, cw = (CW - 3 * cg) / 4;
  for (let i = 0; i < 4; i++) {
    const [big, small, title, vals, fmt] = charts[i];
    const x = M + i * (cw + cg), y = 1.5;
    card(s, x, y, cw, 4.85, { name: `Metric ${i + 1}` });
    text(s, big, { x: x + 0.3, y: y + 0.25, w: cw - 0.6, h: 0.8, fontSize: 40, bold: true, color: C.accent1 });
    text(s, small, { x: x + 0.3, y: y + 1.05, w: cw - 0.6, h: 0.35, fontSize: 14, color: C.text2 });
    s.addChart(pres.charts.BAR, [{ name: title, labels: MODELS, values: vals }], {
      x: x + 0.1, y: y + 1.45, w: cw - 0.2, h: 3.3, barDir: "col", chartColors: BAR3, barGapWidthPct: 40,
      showTitle: true, title, showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: fmt,
      valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false,
      valAxisMinVal: 0, valAxisMaxVal: Math.max(...vals) * 1.18, ...chartText,
    });
  }
  text(s, "Apple M1 Pro laptop · CPU only, 8 threads · same 10 questions about the test PDF · results.csv", { x: M, y: 6.5, w: CW, h: 0.3, fontSize: 11, color: C.text2 });
  s.addNotes("Proof (2 min). Grey is the original 16-bit, cyan 8-bit, violet my 4-bit. The 4-bit file is 3.1 times smaller, uses 2.4 times less memory, writes 2.2 times faster, and got all 10 test questions right, the same as the original. Writing gets faster because the CPU reads fewer bytes per word. The first word is not faster, because reading the prompt is limited by computation.");

  // ===== 6. Hybrid search =====
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Results" });
  s.addText("Better search mattered more than more bits", { placeholder: "title" });
  card(s, M, 1.55, 7.3, 4.95, { name: "Accuracy chart card" });
  s.addChart(pres.charts.BAR, [
    { name: "Meaning only (MiniLM)", labels: MODELS, values: [70, 80, 60] },
    { name: "Hybrid (MiniLM + BM25)", labels: MODELS, values: [100, 100, 100] },
  ], {
    x: M + 0.25, y: 1.7, w: 6.8, h: 4.65, barDir: "col", chartColors: [HEX.accent5, HEX.accent1], barGapWidthPct: 60,
    showTitle: true, title: "Accuracy on the 10 test questions (%)", showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0",
    valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b",
    valAxisMinVal: 0, valAxisMaxVal: 115, ...chartText, catAxisLabelFontSize: 14,
  });
  const facts = [
    ["LuTrendingUp", "60% → 100%", "for the 4-bit model on the test questions", C.accent1, HEX.accent1],
    ["LuShieldCheck", "80% → 90%", "on 10 held-out questions written before any change", C.accent2, HEX.accent2],
    ["LuCircleSlash", "\"I do not know\"", "is still the answer when the PDF has no answer", C.accent4, HEX.accent4],
  ];
  for (let i = 0; i < 3; i++) {
    const [ic, h, b, col, hex] = facts[i];
    const y = 1.75 + i * 1.55;
    await iconBadge(s, ic, rx, y, 0.75, col, hex);
    text(s, h, { x: rx + 0.95, y: y - 0.02, w: rw - 0.95, h: 0.45, fontSize: 22, bold: true, color: C.text1 });
    text(s, b, { x: rx + 0.95, y: y + 0.45, w: rw - 0.95, h: 0.65, fontSize: 14 });
  }
  s.addNotes("With meaning-only search, the right passage for 'Adam optimizer' ranked 17th, so no model could answer. Adding keyword search fixed it: the 4-bit model went from 60 to 100 percent, and every model gives the same answers. On 10 held-out questions written before any change: 80 to 90 percent. What does 4-bit cost? One answer in ten with weak search, nothing with good search.");

  // ===== 7. The app =====
  pres.addSection({ title: "Product" });
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Product" });
  s.addText("From course project to a real desktop app", { placeholder: "title" });
  picture(s, "workspace-light.png", M + 0.05, 1.6, 7.6, 4.75, "SINO Edge answering questions about a research paper, with sources and page numbers");
  const feats = [
    ["LuBookOpenCheck", "Answers with sources", "the passages and page numbers it used"],
    ["LuFiles", "PDF, Word and text", ".pdf, .docx, .txt and .md files"],
    ["LuWifiOff", "Works with Wi-Fi off", "0 outside connections while you use it"],
    ["LuDownload", "Mac and Windows", "free installers: 43 MB and 29 MB"],
  ];
  const fx = M + 8.15, fwid = CW - 8.15;
  for (let i = 0; i < 4; i++) {
    const [ic, h, b] = feats[i];
    const y = 1.65 + i * 1.18;
    await iconBadge(s, ic, fx, y, 0.7, C.accent1, HEX.accent1);
    text(s, h, { x: fx + 0.9, y: y - 0.02, w: fwid - 0.9, h: 0.38, fontSize: 17, bold: true, color: C.text1 });
    text(s, b, { x: fx + 0.9, y: y + 0.36, w: fwid - 0.9, h: 0.5, fontSize: 13 });
  }
  s.addNotes("Beyond the course: I turned the project into a desktop app, Tauri with a local FastAPI engine. The same RAG engine, but anyone can install it on Mac or Windows. It reads PDF, Word and text files, shows its sources and works offline. Tested on a Windows PC with no internet.");

  // ===== 8. Dashboard screens =====
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Product" });
  s.addText("The dashboard: compare models, measure live", { placeholder: "title" });
  const sw = (CW - 0.5) / 2, sh = sw / 1.6;
  picture(s, "models-light.png", M + 0.05, 1.6, sw - 0.1, sh - 0.1, "Models screen: download and switch between the 4-bit and 8-bit versions");
  picture(s, "performance-light.png", M + sw + 0.55, 1.6, sw - 0.1, sh - 0.1, "Performance screen: response time, writing speed and memory for every answer");
  text(s, [{ text: "Models  ", options: { bold: true, color: C.text1 } }, { text: "download, compare and switch the 4-bit and 8-bit versions", options: {} }], { x: M, y: 1.75 + sh, w: sw, h: 0.6, fontSize: 15 });
  text(s, [{ text: "Performance  ", options: { bold: true, color: C.text1 } }, { text: "response time, writing speed and memory for every answer", options: {} }], { x: M + sw + 0.5, y: 1.75 + sh, w: sw, h: 0.6, fontSize: 15 });
  s.addNotes("The course asked for a chat, a model comparison and live stats. In the app these are the Workspace, the Models screen and the Performance screen, which measures every answer on the user's own computer.");

  // ===== 9. Live demo =====
  s = pres.addSlide({ masterName: "CONTENT_DARK", sectionTitle: "Product" });
  s.addText("Live demo: Wi-Fi off", { placeholder: "title" });
  const demo = [
    ["LuWifiOff", "Turn Wi-Fi off", "in front of everyone"],
    ["LuUpload", "Import a document", "read and indexed on the laptop"],
    ["LuMessageCircleQuestion", "Ask a question", "see the answer and its pages"],
    ["LuCircleSlash", "Ask something not in it", "it says it could not find it"],
  ];
  const dw = (CW - 3 * 0.35) / 4;
  for (let i = 0; i < 4; i++) {
    const [ic, h, b] = demo[i];
    const x = M + i * (dw + 0.35), y = 1.9;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: dw, h: 3.4, rectRadius: 0.14, fill: { color: "1D2028" }, line: { color: "343844", width: 1 }, objectName: `Demo ${i + 1}` });
    text(s, String(i + 1), { x: x + 0.35, y: y + 0.3, w: 1, h: 0.6, fontSize: 32, bold: true, color: C.accent6 });
    s.addImage({ data: await icon(ic, "FFFFFF"), x: x + dw - 0.95, y: y + 0.35, w: 0.55, h: 0.55, altText: "" });
    text(s, h, { x: x + 0.35, y: y + 1.6, w: dw - 0.7, h: 0.8, fontSize: 20, bold: true, color: C.background1 });
    text(s, b, { x: x + 0.35, y: y + 2.45, w: dw - 0.7, h: 0.7, fontSize: 15, color: "C3C6D0" });
  }
  text(s, "Backup: a screen recording of the same steps.", { x: M, y: 5.75, w: CW, h: 0.4, fontSize: 14, italic: true, color: "9BA0AD" });
  s.addNotes("Live demo (2 min). Turn Wi-Fi off where everyone can see it. Import a PDF, ask a question, open the sources. Then ask something not in the PDF, like who won the 2022 World Cup. If anything fails, play the backup video.");

  // ===== 10. Deployment =====
  pres.addSection({ title: "Conclusion" });
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Conclusion" });
  s.addText("Where it runs", { placeholder: "title" });
  const where = [
    ["LuLaptop", "On the laptop", "Offline. The main demo: private, nothing leaves the computer.", "localhost · desktop app", C.accent4, HEX.accent4],
    ["LuCloud", "On the cloud", "AWS or Azure VM with the 4-bit model, open to a link. Online by nature.", "http://PUBLIC_IP:8501", C.accent2, HEX.accent2],
    ["LuGlobe", "For everyone", "Free installers, our quantized models and the code, all public.", "sino-edge.vercel.app", C.accent1, HEX.accent1],
  ];
  for (let i = 0; i < 3; i++) {
    const [ic, h, b, tag, col, hex] = where[i];
    const x = M + i * (pw + 0.4), y = 1.65;
    card(s, x, y, pw, 4.2, { name: `Where ${i + 1}` });
    await iconBadge(s, ic, x + 0.4, y + 0.4, 0.9, col, hex);
    text(s, h, { x: x + 0.4, y: y + 1.55, w: pw - 0.8, h: 0.45, fontSize: 21, bold: true, color: C.text1 });
    text(s, b, { x: x + 0.4, y: y + 2.1, w: pw - 0.8, h: 1.1, fontSize: 15 });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.4, y: y + 3.35, w: pw - 0.8, h: 0.5, rectRadius: 0.1, fill: { color: col, transparency: 88 }, line: { type: "none" }, objectName: "Tag" });
    text(s, tag, { x: x + 0.4, y: y + 3.35, w: pw - 0.8, h: 0.5, fontSize: 14, bold: true, color: C.text1, align: "center", valign: "middle" });
  }
  text(s, "Code: github.com/sidicksino/edge-nlp-assistant · Models: huggingface.co/sidicksino/sino-edge-models", { x: M, y: 6.15, w: CW, h: 0.35, fontSize: 12, color: C.text2 });
  s.addNotes("Deployment (30 s). The offline claim is the laptop. For the milestone the 4-bit model also runs on a cloud VM at a public link (show the console screenshot). And anyone can download the app from the website.");

  // ===== 11. Limits and future work =====
  s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Conclusion" });
  s.addText("Limits and next steps", { placeholder: "title" });
  const cols = [
    ["LuTriangleAlert", "Limits", C.accent3, HEX.accent3, [
      "A small model can still misread a passage; the sources let you check",
      "Small test set: 20 keyword questions on one paper",
      "Text only: scanned PDFs and images need OCR",
      "Benchmarked on one laptop (Apple M1 Pro)",
    ]],
    ["LuRocket", "Next steps", C.accent1, HEX.accent1, [
      "Bigger test set and a better quality score",
      "Other small models (Llama 3.2 1B, Qwen2.5 0.5B)",
      "OCR for scans and photos",
      "Questions across several documents; a mobile version",
    ]],
  ];
  for (let i = 0; i < 2; i++) {
    const [ic, h, col, hex, items] = cols[i];
    const x = M + i * (bw + 0.4), y = 1.6;
    card(s, x, y, bw, 4.1, { name: h });
    await iconBadge(s, ic, x + 0.4, y + 0.4, 0.8, col, hex);
    text(s, h, { x: x + 1.4, y: y + 0.55, w: bw - 1.8, h: 0.5, fontSize: 22, bold: true, color: C.text1 });
    s.addText(items.map((t, j) => ({ text: t, options: { bullet: { indent: 18 }, breakLine: j < items.length - 1 } })), {
      isTextBox: true, x: x + 0.4, y: y + 1.5, w: bw - 0.8, h: 2.4, fontSize: 16, color: C.text2, paraSpaceAfter: 12, valign: "top", margin: 0,
    });
  }
  s.addNotes("Limits (30 s). A small model can still make mistakes, which is why it shows its sources. The test set is small. The PDF must contain real text. Next: a bigger test set, other models, OCR, and several documents at once.");

  // ===== 12. Thank you =====
  s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "Conclusion" });
  s.addImage({ path: A("icon.png"), x: (W - 0.9) / 2, y: 1.35, w: 0.9, h: 0.9, altText: "SINO Edge logo" });
  text(s, "Thank you. Questions?", { x: M, y: 2.5, w: CW, h: 1.0, fontSize: 48, bold: true, color: C.background1, align: "center" });
  text(s, "3× smaller · 2× faster · same accuracy · works offline", { x: M, y: 3.55, w: CW, h: 0.5, fontSize: 20, color: C.accent6, align: "center" });
  const links = [["LuGlobe", "sino-edge.vercel.app"], ["LuGithub", "github.com/sidicksino/edge-nlp-assistant"]];
  for (let i = 0; i < 2; i++) {
    const x = i === 0 ? 2.6 : 6.55, y = 4.85;
    s.addImage({ data: await icon(links[i][0], HEX.accent6), x, y: y + 0.03, w: 0.34, h: 0.34, altText: "" });
    text(s, links[i][1], { x: x + 0.5, y, w: 4.2, h: 0.4, fontSize: 16, color: "D7D9E0", valign: "middle" });
  }
  s.addNotes("Likely questions: What is quantization? Why not ChatGPT? What is RAG? What do you lose with 4-bit? How do you measure accuracy? What did you do yourself? What is GGUF? Short answers are in docs/DEMO_SCRIPT.md, part C.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("Wrote " + OUT);
})().catch((e) => { console.error(e); process.exit(1); });
