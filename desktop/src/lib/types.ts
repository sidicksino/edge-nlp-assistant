/** Shapes of the data the local backend returns (backend/api.py). */

export type Doc = {
  id: string;
  name: string;
  pages: number;
  chunks: number;
  size_bytes: number;
  added: number; // seconds since 1970
  status: "indexing" | "indexed" | "failed";
  progress: number;
  error: string | null;
};

export type Source = { chunk: number; page: number; text: string; score: number };

export type Metrics = {
  model: string;
  search_ms: number;
  model_load_s: number;
  first_token_s: number;
  total_s: number;
  tokens: number;
  tokens_per_s: number;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources?: Source[] | null;
  metrics?: Metrics | null;
  error?: string;
};

export type ChatSummary = { id: string; title: string; doc_id: string; doc_name: string | null; updated: number; preview: string | null };
export type Chat = { id: string; title: string; doc_id: string; updated: number; messages: Message[] };

export type Model = {
  id: string;
  kind: "llm" | "embedding" | "speech";
  name: string;
  quant: string;
  bits: string;
  file: string;
  size_bytes: number;
  installed: boolean;
  active: boolean;
  loaded: boolean;
  download: { done: number; total: number; checking?: boolean } | null;
  download_error: string | null;
};

export type Storage = { models_bytes: number; documents_bytes: number; free_bytes: number; data_dir: string; models_dir: string };

/** One line of the streamed answer (POST /ask). */
export type AskEvent =
  | { type: "chat"; chat_id: string }
  | { type: "sources"; sources: Source[]; search_ms: number }
  | { type: "token"; text: string }
  | { type: "done"; text: string; metrics: Metrics; message_id: string }
  | { type: "error"; message: string };

export type Stats = {
  memory_mb: number;
  cpu_percent: number;
  system_memory_mb: number;
  system_memory_used_percent: number;
  threads: number;
  cpu_cores: number;
  active_model: string;
  model_loaded: boolean;
  model_load_s: number | null;
  internet: { attempts: number; last: string[]; blocking: boolean } | null;
};

export type UpdateInfo = { current: string; latest: string; available: boolean; url: string };
