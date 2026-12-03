import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AskEvent } from "@/lib/types";

/**
 * Connection to the local AI engine (Python backend on 127.0.0.1).
 * The Tauri shell starts it and tells us its port and secret token.
 * In a plain browser (npm run dev) there is no engine: status "preview".
 */
export type BackendStatus =
  | { status: "starting" }
  | { status: "ready"; port: number; token: string }
  | { status: "error"; message: string }
  | { status: "preview" };

let current: BackendStatus = { status: "starting" };
const subscribers = new Set<(s: BackendStatus) => void>();

function publish(s: BackendStatus) {
  current = s;
  subscribers.forEach((fn) => fn(s));
}

let started = false;
function start() {
  if (started) return;
  started = true;
  if (!isTauri()) {
    // Development in a browser: optionally point at a backend started by hand.
    const port = Number(import.meta.env.VITE_BACKEND_PORT);
    const token = import.meta.env.VITE_BACKEND_TOKEN as string | undefined;
    publish(port && token ? { status: "ready", port, token } : { status: "preview" });
    return;
  }
  // The engine can be ready in about a second, before this window is listening, so the
  // one-time "backend-status" event may be missed. So: listen first, then ask the shell,
  // and keep asking every half second while still "starting".
  const ask = () =>
    invoke<BackendStatus>("backend_status")
      .then((s) => {
        if (current.status === "starting" && s.status !== "starting") publish(s);
      })
      .catch(() => {});
  listen<BackendStatus>("backend-status", (e) => publish(e.payload))
    .catch(() => {})
    .finally(ask);
  const timer = setInterval(() => {
    if (current.status !== "starting") clearInterval(timer);
    else ask();
  }, 500);
}

/** React hook: the engine's current status, updated live. */
export function useBackend(): BackendStatus {
  const [s, setS] = useState<BackendStatus>(current);
  useEffect(() => {
    start();
    setS(current);
    subscribers.add(setS);
    return () => {
      subscribers.delete(setS);
    };
  }, []);
  return s;
}

/** Call the engine. Throws with the engine's message when a request fails. */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await rawFetch(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Same as api() but returns the Response (used for streamed answers). */
export async function rawFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (current.status !== "ready") throw new Error("The AI engine is not ready yet");
  const res = await fetch(`http://127.0.0.1:${current.port}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${current.token}` },
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = (await res.json()).detail ?? message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  return res;
}

/**
 * Ask a question; the answer arrives piece by piece (one JSON object per line).
 * `onEvent` is called for each piece. Pass an AbortSignal to stop early.
 */
export async function askStream(
  body: { doc_id: string; question: string; chat_id: string | null; k: number },
  onEvent: (e: AskEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await rawFetch("/ask", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    signal,
  });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as AskEvent);
    }
  }
}
