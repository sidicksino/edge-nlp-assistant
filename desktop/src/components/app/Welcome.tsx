import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { cleanName, setPrefs } from "@/lib/prefs";
import { BrandMark } from "@/components/app/common";

/**
 * First launch only: asks what to call the user, for the greeting on Home.
 * Shown once; "Skip" is fine too. The name can be changed later in Settings.
 * It stays on this computer like every other setting.
 */
export function Welcome() {
  const [value, setValue] = useState("");
  const name = cleanName(value);

  const save = (e: FormEvent) => {
    e.preventDefault();
    setPrefs({ name, nameAsked: true });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-6 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px]">
        <div className="aurora absolute inset-0" />
      </div>
      <form onSubmit={save} className="relative w-full max-w-[420px] rounded-2xl border bg-surface/95 p-8 text-center shadow-2xl">
        <BrandMark className="mx-auto size-11" />
        <h1 id="welcome-title" className="mt-5 font-serif text-[28px] leading-tight">Welcome to SINO Edge</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
          Ask questions about your documents, answered by an AI that runs on this computer.
        </p>
        <label htmlFor="welcome-name" className="mt-7 block text-left text-[13px] font-medium">
          What should we call you?
        </label>
        <input
          id="welcome-name"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={60}
          placeholder="Your first name"
          autoComplete="given-name"
          className="mt-2 h-11 w-full rounded-xl border bg-background px-3.5 text-[15px] outline-none transition placeholder:text-muted-foreground focus:border-brand focus:ring-3 focus:ring-brand/20"
        />
        <button
          type="submit"
          disabled={!name}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-[14px] font-medium text-background transition hover:opacity-90 disabled:opacity-40"
        >
          Continue <ArrowRight className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setPrefs({ nameAsked: true })}
          className="mt-2 h-9 w-full rounded-lg text-[13px] text-muted-foreground transition hover:text-foreground"
        >
          Skip
        </button>
        <p className="mt-3 text-[11.5px] text-muted-foreground">Only used for the greeting. It stays on this computer; change it any time in Settings.</p>
      </form>
    </div>
  );
}
