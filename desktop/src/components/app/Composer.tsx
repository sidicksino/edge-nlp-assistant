import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, ChevronDown, Cpu, FileText, Paperclip, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCEPT, docTitle, isPaged } from "@/lib/format";
import { useData } from "@/lib/data";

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

/** The question box: document, model, and send. Enter sends, Shift+Enter = new line. */
export function Composer({ onSend, docId, onDocChange, large, busy, onStop, disabled, placeholder }: Props) {
  const { docs, activeModel, importFiles } = useData();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const doc = docs.find((d) => d.id === docId);
  const ready = docs.filter((d) => d.status === "indexed");
  const canSend = !!text.trim() && !busy && !disabled && !!doc;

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
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        rows={large ? 3 : 1}
        placeholder={placeholder ?? (doc ? `Ask anything about ${docTitle(doc.name)}…` : "Import a document to start asking questions…")}
        className={cn(
          "block w-full resize-none bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/80",
          large ? "min-h-[92px]" : "max-h-40 min-h-[48px]",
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

        {busy && onStop ? (
          <button onClick={onStop} className="ml-auto grid size-8 place-items-center rounded-lg bg-foreground text-background transition hover:opacity-90" title="Stop" aria-label="Stop">
            <Square className="size-3.5 fill-current" />
          </button>
        ) : (
          <button
            onClick={send}
            disabled={!canSend}
            className="ml-auto grid size-8 place-items-center rounded-lg bg-foreground text-background transition hover:opacity-90 disabled:opacity-30"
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
