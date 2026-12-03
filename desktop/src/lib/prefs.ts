import { useEffect, useState } from "react";

/** Small settings kept on this computer (localStorage), shared between screens. */
export type Prefs = {
  passages: number; // chunks given to the model per answer (TOP_K)
  offline: boolean; // offline mode: no model downloads
  name: string; // the user's name for the greeting ("" = none given)
  nameAsked: boolean; // the welcome screen was shown once (answered or skipped)
};

const KEY = "sino-edge-prefs";
const DEFAULTS: Prefs = { passages: 3, offline: false, name: "", nameAsked: false };

/** Trim and shorten a typed name; "" when nothing is left. */
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 40);

/** "Good morning" / "Good afternoon" / "Good evening", from this computer's clock. */
export function greeting(date = new Date()) {
  const h = date.getHours();
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
}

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
