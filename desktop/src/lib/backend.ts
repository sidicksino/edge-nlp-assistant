import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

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
  listen<BackendStatus>("backend-status", (e) => publish(e.payload));
  invoke<BackendStatus>("backend_status").then((s) => {
    if (current.status === "starting") publish(s); // an event may already have arrived
  });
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
