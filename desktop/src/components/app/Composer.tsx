import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, ChevronDown, Cpu, FileText, LoaderCircle, Mic, Paperclip, Square } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ACCEPT, docTitle, isPaged } from "@/lib/format";
import { useData } from "@/lib/data";
import { MAX_SECONDS, startRecording, transcribe, type Recording } from "@/lib/voice";

type Props = {
  onSend: (text: string) => void;
  docId: string | null;
  onDocChange?: (id: string) => void;
  large?: boolean;
  busy?: boolean;
  onStop?: () => void;
  disabled?: boolean;
  placeholder?: string;
};

const MAX_BOX = 280; // about 10 lines

/** The question box: document, model, and send. Enter sends, Shift+Enter = new line. */
export function Composer({ onSend, docId, onDocChange, large, busy, onStop, disabled, placeholder }: Props) {
  const { docs, activeModel, importFiles } = useData();
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const [listening, setListening] = useState(false);
  const before = useRef(""); // what was in the box when the recording started
  const [open, setOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const doc = docs.find((d) => d.id === docId);
  const ready = docs.filter((d) => d.status === "indexed");
  // The box grows with its text, line by line (typed or spoken), up to MAX_BOX px; then it scrolls.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_BOX)}px`;
    el.style.overflowY = el.scrollHeight > MAX_BOX ? "auto" : "hidden";
    if (listening) el.scrollTop = el.scrollHeight; // keep the newest spoken words in view
  }, [text, listening]);

  const canSend = !!text.trim() && !busy && !disabled && !!doc && !listening;

  function send() {
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  return (
    <div className="relative rounded-2xl border bg-surface shadow-[0_8px_30px_-12px_oklch(0_0_0/0.35)] transition focus-within:border-brand/40 focus-within:ring-4 focus-within:ring-brand/10">
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={listening}
        onKeyDown={onKey}
        rows={large ? 3 : 1}
        placeholder={placeholder ?? (doc ? `Ask anything about ${docTitle(doc.name)}…` : "Import a document to start asking questions…")}
        className={cn(
          "block w-full resize-none bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/80",
          listening && "text-muted-foreground",
          large ? "min-h-[92px]" : "min-h-[48px]",
        )}
      />
      <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-2.5">
        <button
          onClick={() => fileInput.current?.click()}
          className="grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-accent hover:text-foreground"
          title="Import a PDF, Word or text file"
          aria-label="Import a document"
        >
          <Paperclip className="size-4" />
        </button>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) importFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="relative">
          <button
            onClick={() => setOpen((o) => !o)}
            disabled={!ready.length}
            className="flex h-8 max-w-[260px] items-center gap-1.5 rounded-lg border bg-secondary/60 px-2.5 text-[12px] text-foreground transition hover:bg-accent disabled:opacity-50"
          >
            <FileText className="size-3.5 text-brand" />
            <span className="truncate">{doc?.name ?? "No document ready"}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </button>
          {open && <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />}
          {open && (
            <div className="absolute bottom-10 left-0 z-20 max-h-72 w-72 overflow-y-auto rounded-xl border bg-popover p-1 shadow-xl animate-in fade-in-0 zoom-in-95">
              <div className="px-2.5 py-1.5 text-[11px] text-muted-foreground">Answer from</div>
              {ready.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    onDocChange?.(d.id);
                    setOpen(false);
                  }}
                  className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-accent", d.id === docId && "bg-accent")}
                >
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{d.name}</span>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">{d.pages} {isPaged(d.name) ? "p" : "parts"}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] text-muted-foreground" title="Local model, CPU only">
          <Cpu className="size-3.5" />
          {activeModel?.installed ? `Qwen 2.5 · ${activeModel.bits}` : "No model"}
        </div>

        <VoiceButton
          disabled={busy || disabled}
          onStart={() => {
            before.current = text.trimEnd();
            setListening(true);
          }}
          onLive={(t, final) => {
            // Live: the words so far replace the previous guess, after what was already typed.
            setText(before.current && t ? `${before.current} ${t}` : before.current || t);
            if (final) {
              setListening(false);
              box.current?.focus();
            }
          }}
        />

        {busy && onStop ? (
          <button onClick={onStop} className="grid size-8 place-items-center rounded-lg bg-foreground text-background transition hover:opacity-90" title="Stop" aria-label="Stop">
            <Square className="size-3.5 fill-current" />
          </button>
        ) : (
          <button
            onClick={send}
            disabled={!canSend}
            className="grid size-8 place-items-center rounded-lg bg-foreground text-background transition hover:opacity-90 disabled:opacity-30"
            title="Send (Enter)"
            aria-label="Send (Enter)"
          >
            <ArrowUp className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 🎤 Voice question: click to start, click again to stop. The words appear in the box
 * while you speak, and the whole recording is read once more at the end; check, then send. Speech is turned into text on this computer
 * (whisper.cpp, Whisper base.en 5-bit); the sound never leaves it.
 */
type VoiceProps = { onStart: () => void; onLive: (text: string, final: boolean) => void; disabled?: boolean };

function VoiceButton({ onStart, onLive, disabled }: VoiceProps) {
  const { models } = useData();
  const voice = models.find((m) => m.kind === "speech");
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const rec = useRef<Recording | null>(null);

  // Timer and level meter while recording; stop by itself after MAX_SECONDS.
  useEffect(() => {
    if (state !== "recording") return;
    const started = Date.now();
    const t = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      setLevel(rec.current?.level() ?? 0);
      if (s >= MAX_SECONDS) void stop();
    }, 100);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // Live text: while you speak, the audio so far is turned into text again and again
  // (one at a time, ~0.25 s each), so the words appear in the box as you talk.
  useEffect(() => {
    if (state !== "recording") return;
    let alive = true;
    void (async () => {
      while (alive) {
        await new Promise((r) => window.setTimeout(r, 700));
        const r = rec.current;
        if (!alive || !r || r.seconds() < 0.8) continue;
        try {
          const { text } = await transcribe(r.snapshot());
          if (alive && rec.current === r && text) onLive(text, false);
        } catch {
          /* a guess failed: the next one or the final text will do */
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // Leaving the screen while recording: release the microphone.
  useEffect(() => () => rec.current?.cancel(), []);

  async function start() {
    if (!voice?.installed) {
      toast.error("The voice model is not downloaded", {
        description: "Open Models and download Whisper base.en (57 MB). After that, voice works offline.",
      });
      return;
    }
    try {
      rec.current = await startRecording();
      onStart();
      setSeconds(0);
      setState("recording");
    } catch {
      toast.error("No access to the microphone", {
        description: "Allow SINO Edge to use the microphone (macOS: System Settings › Privacy & Security › Microphone).",
      });
    }
  }

  async function stop() {
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    setState("working");
    try {
      const { text } = await transcribe(await r.stop());
      onLive(text, true); // the final text, from the whole recording
      if (!text) toast("No words heard", { description: "Speak a little closer to the microphone and try again." });
    } catch (e) {
      onLive("", true);
      toast.error("Could not understand the recording", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setState("idle");
    }
  }

  function cancel() {
    rec.current?.cancel();
    rec.current = null;
    onLive("", true); // back to what was typed before
    setState("idle");
  }

  if (state === "recording") {
    return (
      <button
        onClick={() => void stop()}
        className="ml-auto grid size-8 place-items-center rounded-lg bg-bad text-white transition hover:opacity-90"
        // a soft ring that follows your voice: the only sign it is listening
        style={{ boxShadow: `0 0 0 ${2 + Math.min(4, level * 16)}px oklch(0.63 0.2 25 / 0.25)` }}
        title={`Stop (${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}) · Esc cancels`}
        aria-label="Stop recording"
      >
        <Square className="size-3.5 fill-current" />
      </button>
    );
  }

  return (
    <button
      onClick={() => void start()}
      disabled={disabled || state === "working"}
      className="ml-auto grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:opacity-40"
      title={state === "working" ? "Writing what you said…" : "Ask with your voice (works offline)"}
      aria-label="Ask with your voice"
    >
      {state === "working" ? <LoaderCircle className="size-4 animate-spin" /> : <Mic className="size-4" />}
    </button>
  );
}
