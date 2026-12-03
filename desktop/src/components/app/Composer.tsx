import { useState, type KeyboardEvent } from "react";
import { ArrowUp, ChevronDown, Cpu, FileText, Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";
import { documents, models } from "@/data/sample";

type Props = {
  onSend: (text: string) => void;
  docId: string;
  onDocChange?: (id: string) => void;
  large?: boolean;
  busy?: boolean;
  placeholder?: string;
};

/** The question box: document context, model, and send. Enter sends, Shift+Enter = new line. */
export function Composer({ onSend, docId, onDocChange, large, busy, placeholder }: Props) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const doc = documents.find((d) => d.id === docId);
  const model = models.find((m) => m.state === "active");
  const ready = documents.filter((d) => d.status === "indexed");

  function send() {
    const t = text.trim();
    if (!t || busy) return;
    onSend(t);
    setText("");
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  return (
    <div
      className={cn(
        "relative rounded-2xl border bg-surface shadow-[0_8px_30px_-12px_oklch(0_0_0/0.35)] transition focus-within:border-brand/40 focus-within:ring-4 focus-within:ring-brand/10",
      )}
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        rows={large ? 3 : 1}
        placeholder={placeholder ?? "Ask anything about your document…"}
        className={cn(
          "block w-full resize-none bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/80",
          large ? "min-h-[92px]" : "max-h-40 min-h-[48px]",
        )}
      />
      <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-2.5">
        <button className="grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-accent hover:text-foreground" title="Import a PDF" aria-label="Import a PDF">
          <Paperclip className="size-4" />
        </button>

        <div className="relative">
          <button
            onClick={() => setOpen((o) => !o)}
            className="flex h-8 max-w-[260px] items-center gap-1.5 rounded-lg border bg-secondary/60 px-2.5 text-[12px] text-foreground transition hover:bg-accent"
          >
            <FileText className="size-3.5 text-brand" />
            <span className="truncate">{doc?.name ?? "Choose a document"}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </button>
          {open && <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />}
          {open && (
            <div className="absolute bottom-10 left-0 z-20 w-72 rounded-xl border bg-popover p-1 shadow-xl animate-in fade-in-0 zoom-in-95">
              <div className="px-2.5 py-1.5 text-[11px] text-muted-foreground">Answer from</div>
              {ready.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    onDocChange?.(d.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-accent",
                    d.id === docId && "bg-accent",
                  )}
                >
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{d.name}</span>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">{d.pages} p</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] text-muted-foreground" title="Local model, CPU only">
          <Cpu className="size-3.5" />
          Qwen 2.5 · {model?.bits}
        </div>

        <button
          onClick={send}
          disabled={!text.trim() || busy}
          className="ml-auto grid size-8 place-items-center rounded-lg bg-foreground text-background transition hover:opacity-90 disabled:opacity-30"
          title="Send (Enter)" aria-label="Send (Enter)"
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
    </div>
  );
}
