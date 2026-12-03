import { useEffect, useState } from "react";

/** Name shown in the greeting and the sidebar. */
export const USER_NAME = "Sidick";

/** Small settings kept on this computer (localStorage), shared between screens. */
export type Prefs = {
  passages: number; // chunks given to the model per answer (TOP_K)
  offline: boolean; // offline mode: no model downloads
};

const KEY = "sino-edge-prefs";
const DEFAULTS: Prefs = { passages: 3, offline: false };

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

const listeners = new Set<(p: Prefs) => void>();

export function setPrefs(patch: Partial<Prefs>) {
  const next = { ...read(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((fn) => fn(next));
}

export function getPrefs(): Prefs {
  return read();
}

export function usePrefs(): Prefs {
  const [p, setP] = useState(read);
  useEffect(() => {
    listeners.add(setP);
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}
