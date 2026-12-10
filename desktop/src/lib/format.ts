/** Small display helpers. */

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(bytes >= 1e8 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/** "Just now", "12 min ago", "3 h ago", "Yesterday", "2 Dec". `t` is seconds since 1970. */
export function timeAgo(t: number): string {
  const s = Date.now() / 1000 - t;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  const d = new Date(t * 1000);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `${Math.floor(s / 3600)} h ago`;
  const yesterday = new Date(today.getTime() - 86400000);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function clockTime(t: number): string {
  return new Date(t * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/**
 * Our benchmark on the test laptop, Apple M1 Pro (results.csv, hybrid search, 2026-12-03):
 * memory after loading and writing speed, per model. Shown next to each model.
 */
export const BENCHMARK: Record<string, { memoryMb: number; tokensPerS: number | null; accuracy: number | null }> = {
  Q4_K_M: { memoryMb: 1350, tokensPerS: 69.6, accuracy: 100 },
  Q8_0: { memoryMb: 2041, tokensPerS: 55.9, accuracy: 100 },
  F32: { memoryMb: 220, tokensPerS: null, accuracy: null },
  Q5_1: { memoryMb: 245, tokensPerS: null, accuracy: null }, // Whisper base.en, measured 2026-12-09
};

/** Document types the app can read (backend/readers.py). */
export const ACCEPT = ".pdf,.docx,.pptx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/markdown";
export const isSupported = (name: string) => /\.(pdf|docx|pptx|txt|md)$/i.test(name);

/** "Amina CV.docx" -> "Amina CV" */
export const docTitle = (name: string) => name.replace(/\.(pdf|docx|pptx|txt|md)$/i, "");

/** PDFs have pages, PowerPoint files slides; Word and text files are cut into parts of about one page. */
export const isPaged = (name?: string) => !name || /\.pdf$/i.test(name);
const isSlides = (name?: string) => !!name && /\.pptx$/i.test(name);
export const unitShort = (name?: string) => (isPaged(name) ? "p." : isSlides(name) ? "slide" : "part");
export const unitWord = (name: string | undefined, n: number) =>
  isPaged(name) ? (n === 1 ? "page" : "pages") : isSlides(name) ? (n === 1 ? "slide" : "slides") : n === 1 ? "part" : "parts";
/** Short count for lists: "15 p", "10 slides", "3 parts". */
export const unitCount = (name: string | undefined, n: number) => `${n} ${isPaged(name) ? "p" : unitWord(name, n)}`;
