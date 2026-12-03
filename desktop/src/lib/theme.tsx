import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemeChoice = "dark" | "light" | "system";

type ThemeState = {
  choice: ThemeChoice;
  resolved: "dark" | "light";
  setChoice: (c: ThemeChoice) => void;
};

const ThemeContext = createContext<ThemeState | null>(null);
// "-choice": saved only when the user picks a theme in Settings. (Until 0.1.0 the old key
// "sino-edge-theme" was saved at every launch, so it cannot tell a real choice from the old default.)
const STORAGE_KEY = "sino-edge-theme-choice";

function systemTheme(): "dark" | "light" {
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Light is the default; a theme picked in Settings is remembered between launches. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(
    () =>
      ((import.meta.env.DEV && new URLSearchParams(window.location.search).get("theme")) as ThemeChoice | null) ??
      (localStorage.getItem(STORAGE_KEY) as ThemeChoice | null) ??
      "light",
  );
  const [system, setSystem] = useState(systemTheme);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => setSystem(systemTheme());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolved = choice === "system" ? system : choice;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.style.colorScheme = resolved;
  }, [resolved]);

  const choose = (c: ThemeChoice) => {
    localStorage.setItem(STORAGE_KEY, c);
    localStorage.removeItem("sino-edge-theme"); // old key, no longer used
    setChoice(c);
  };

  return (
    <ThemeContext.Provider value={{ choice, resolved, setChoice: choose }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
