/**
 * SAMPLE DATA for the Phase 3 interface.
 * Replaced by real data from the local backend in Phases 6–7.
 * Model sizes and speeds come from our own benchmark (results.csv, 2026-12-03).
 */

export type DocStatus = "indexed" | "indexing" | "failed";

export type Doc = {
  id: string;
  name: string;
  pages: number;
  chunks: number;
  sizeMb: number;
  added: string;
  status: DocStatus;
  progress?: number; // 0–100 while indexing
  error?: string;
};

export const documents: Doc[] = [
  { id: "d1", name: "Attention Is All You Need.pdf", pages: 15, chunks: 99, sizeMb: 2.1, added: "Today, 09:12", status: "indexed" },
  { id: "d2", name: "Lecture 07 – Quantization.pdf", pages: 32, chunks: 214, sizeMb: 4.8, added: "Today, 08:40", status: "indexing", progress: 62 },
  { id: "d3", name: "Edge AI Survey 2025.pdf", pages: 24, chunks: 171, sizeMb: 3.3, added: "Yesterday", status: "indexed" },
  { id: "d4", name: "Thesis draft v3.pdf", pages: 48, chunks: 352, sizeMb: 1.9, added: "2 Dec", status: "indexed" },
  { id: "d5", name: "Scanned receipt.pdf", pages: 1, chunks: 0, sizeMb: 0.6, added: "1 Dec", status: "failed", error: "No text found — scanned image PDFs need OCR" },
];

export type Source = { docId: string; doc: string; page: number; chunk: number; score: number; text: string };

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
  metrics?: { firstTokenS: number; tokensPerS: number; totalS: number; model: string };
};

export type Chat = { id: string; title: string; docId: string; updated: string; preview: string; messages: Message[] };

export const chats: Chat[] = [
  {
    id: "c1",
    title: "Optimizer and learning rate",
    docId: "d1",
    updated: "12 min ago",
    preview: "The Transformer was trained with the Adam optimizer…",
    messages: [
      { id: "m1", role: "user", text: "What optimizer was used to train the Transformer?" },
      {
        id: "m2",
        role: "assistant",
        text: "The Transformer was trained with the **Adam optimizer**, using β₁ = 0.9, β₂ = 0.98 and ε = 10⁻⁹. The learning rate was increased linearly for the first 4,000 warm-up steps and then decreased in proportion to the inverse square root of the step number.",
        metrics: { firstTokenS: 1.28, tokensPerS: 69.6, totalS: 1.9, model: "Qwen2.5-1.5B · Q4_K_M" },
        sources: [
          { docId: "d1", doc: "Attention Is All You Need.pdf", page: 7, chunk: 52, score: 0.301, text: "5.3 Optimizer — We used the Adam optimizer with β1 = 0.9, β2 = 0.98 and ϵ = 10−9. We varied the learning rate over the course of training, according to the formula…" },
          { docId: "d1", doc: "Attention Is All You Need.pdf", page: 7, chunk: 53, score: 0.412, text: "This corresponds to increasing the learning rate linearly for the first warmup_steps training steps, and decreasing it thereafter proportionally to the inverse square root of the step number. We used warmup_steps = 4000." },
          { docId: "d1", doc: "Attention Is All You Need.pdf", page: 8, chunk: 60, score: 0.458, text: "We estimate the number of floating point operations used to train a model by multiplying the training time, the number of GPUs used…" },
        ],
      },
      { id: "m3", role: "user", text: "How long did it take to train the big model?" },
      {
        id: "m4",
        role: "assistant",
        text: "The big model was trained for **300,000 steps, which took 3.5 days** on 8 NVIDIA P100 GPUs.",
        metrics: { firstTokenS: 1.12, tokensPerS: 70.3, totalS: 1.4, model: "Qwen2.5-1.5B · Q4_K_M" },
        sources: [
          { docId: "d1", doc: "Attention Is All You Need.pdf", page: 7, chunk: 51, score: 0.588, text: "For our big models, step time was 1.0 seconds. The big models were trained for 300,000 steps (3.5 days)." },
        ],
      },
    ],
  },
  { id: "c2", title: "Attention heads", docId: "d1", updated: "1 h ago", preview: "The Transformer uses 8 parallel attention layers…", messages: [] },
  { id: "c3", title: "Quantization error sources", docId: "d2", updated: "Yesterday", preview: "Rounding weights to 4 bits introduces…", messages: [] },
  { id: "c4", title: "Edge devices compared", docId: "d3", updated: "Yesterday", preview: "The survey compares Jetson, Coral and…", messages: [] },
  { id: "c5", title: "Thesis chapter 2 summary", docId: "d4", updated: "2 Dec", preview: "Chapter 2 reviews retrieval-augmented…", messages: [] },
];

export type ModelInfo = {
  id: string;
  name: string;
  role: "Language model" | "Embedding model";
  quant: string;
  bits: string;
  sizeGb: number;
  memoryMb: number | null;
  speed: number | null; // writing tokens/s
  accuracy: number | null;
  state: "active" | "installed" | "available" | "downloading";
  progress?: number;
  note: string;
};

export const models: ModelInfo[] = [
  { id: "q4", name: "Qwen2.5-1.5B-Instruct", role: "Language model", quant: "Q4_K_M", bits: "4-bit", sizeGb: 0.99, memoryMb: 1350, speed: 69.6, accuracy: 100, state: "active", note: "Recommended · smallest and fastest" },
  { id: "q8", name: "Qwen2.5-1.5B-Instruct", role: "Language model", quant: "Q8_0", bits: "8-bit", sizeGb: 1.65, memoryMb: 2041, speed: 55.9, accuracy: 100, state: "available", note: "Closer to the original, needs more memory" },
  { id: "emb", name: "all-MiniLM-L6-v2", role: "Embedding model", quant: "F32", bits: "32-bit", sizeGb: 0.091, memoryMb: 220, speed: null, accuracy: null, state: "installed", note: "Required · turns text into vectors for search" },
];

export const storage = { usedGb: 1.08, appGb: 0.12, docsGb: 0.013, freeGb: 182 };

export type Answer = { time: string; question: string; model: string; firstTokenS: number; tokensPerS: number; searchMs: number; totalS: number };

export const recentAnswers: Answer[] = [
  { time: "09:41", question: "What optimizer was used to train the Transformer?", model: "Q4_K_M", firstTokenS: 1.28, tokensPerS: 69.6, searchMs: 14, totalS: 1.9 },
  { time: "09:42", question: "How long did it take to train the big model?", model: "Q4_K_M", firstTokenS: 1.12, tokensPerS: 70.3, searchMs: 11, totalS: 1.4 },
  { time: "09:44", question: "What is the dimension d_model?", model: "Q4_K_M", firstTokenS: 1.3, tokensPerS: 68.1, searchMs: 12, totalS: 1.5 },
  { time: "09:47", question: "Which country won the 2018 World Cup?", model: "Q4_K_M", firstTokenS: 0.94, tokensPerS: 64.2, searchMs: 10, totalS: 1.0 },
];

export const suggestions = [
  { icon: "summary", label: "Summarize a document" },
  { icon: "number", label: "Find a number or date" },
  { icon: "explain", label: "Explain a term" },
  { icon: "compare", label: "Compare two sections" },
] as const;

export const user = { name: "Sidick" };
