import { useEffect, useRef, useState } from "react";
import { Check, Copy, FileText, Gauge, Plus, Quote, Timer, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { chats, documents, type Message } from "@/data/sample";
import { Composer } from "@/components/app/Composer";
import { BrandMark, RichText } from "@/components/app/common";

const PREVIEW_ANSWER =
  "This is a **preview of the interface**. In Phase 6 this answer will come from Qwen 2.5 running on this computer, using the three most relevant passages of your document, with the pages it used listed on the right.";

type Props = {
  chatId: string | null;
  docId: string;
  onDocChange: (id: string) => void;
  pendingQuestion: string | null;
  onPendingConsumed: () => void;
  onNewChat: () => void;
};

export function Workspace({ chatId, docId, onDocChange, pendingQuestion, onPendingConsumed, onNewChat }: Props) {
  const chat = chats.find((c) => c.id === chatId) ?? null;
  const [messages, setMessages] = useState<Message[]>(chat?.messages ?? []);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  // A different chat was opened: show its messages.
  useEffect(() => {
    setMessages(chat?.messages ?? []);
    setSelected(null);
    setStreamingId(null);
    if (timer.current) window.clearInterval(timer.current);
  }, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A question asked on the Home screen.
  useEffect(() => {
    if (pendingQuestion) {
      ask(pendingQuestion);
      onPendingConsumed();
    }
  }, [pendingQuestion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
  }, []);

  function ask(question: string) {
    const id = crypto.randomUUID();
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", text: question }, { id, role: "assistant", text: "" }]);
    setStreamingId(id);
    setSelected(id);
    // Simulated streaming, word by word, until the real backend is connected.
    const words = PREVIEW_ANSWER.split(" ");
    let i = 0;
    timer.current = window.setInterval(() => {
      i += 1;
      setMessages((m) => m.map((msg) => (msg.id === id ? { ...msg, text: words.slice(0, i).join(" ") } : msg)));
      if (i >= words.length) {
        window.clearInterval(timer.current!);
        setStreamingId(null);
        setMessages((m) =>
          m.map((msg) =>
            msg.id === id ? { ...msg, metrics: { firstTokenS: 1.3, tokensPerS: 69.6, totalS: 2.4, model: "Preview" } } : msg,
          ),
        );
      }
    }, 45);
  }

  const assistantMsgs = messages.filter((m) => m.role === "assistant");
  const focus = messages.find((m) => m.id === selected) ?? assistantMsgs[assistantMsgs.length - 1];
  const doc = documents.find((d) => d.id === docId);

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 border-b px-6">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-medium">{chat?.title ?? "New conversation"}</div>
            <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <FileText className="size-3" /> {doc?.name}
            </div>
          </div>
          <button onClick={onNewChat} className="ml-auto flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] transition hover:bg-accent">
            <Plus className="size-3.5" /> New chat
          </button>
        </header>

        {/* Messages */}
        <div ref={scroller} className="thin-scroll min-h-0 flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            <EmptyState docName={doc?.name ?? ""} onAsk={ask} />
          ) : (
            <div className="mx-auto max-w-[760px] space-y-7 px-8 py-8">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[80%] rounded-2xl rounded-br-md bg-secondary px-4 py-2.5 text-[14.5px] leading-relaxed">{m.text}</div>
                  </div>
                ) : (
                  <AssistantMessage
                    key={m.id}
                    msg={m}
                    streaming={m.id === streamingId}
                    selected={focus?.id === m.id}
                    onSelect={() => setSelected(m.id)}
                  />
                ),
              )}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-[760px] px-8 pb-5">
          <Composer docId={docId} onDocChange={onDocChange} onSend={ask} busy={!!streamingId} />
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Answers come only from your document, on this computer. Check important facts in the source pages.
          </p>
        </div>
      </div>

      <SourcesPanel msg={focus} />
    </div>
  );
}

function AssistantMessage({ msg, streaming, selected, onSelect }: { msg: Message; streaming: boolean; selected: boolean; onSelect: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(msg.text.replace(/\*\*/g, ""));
    setCopied(true);
    toast.success("Answer copied");
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex gap-3.5">
      <BrandMark className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className={cn("text-[14.5px] leading-[1.7] text-foreground/90", streaming && "stream-caret")}>
          <RichText text={msg.text} />
        </div>
        {!streaming && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            <button onClick={copy} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted-foreground transition hover:bg-accent hover:text-foreground">
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
            </button>
            {msg.sources && (
              <button
                onClick={onSelect}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition hover:bg-accent hover:text-foreground",
                  selected ? "text-brand" : "text-muted-foreground",
                )}
              >
                <Quote className="size-3.5" /> {msg.sources.length} {msg.sources.length === 1 ? "source" : "sources"} · p. {[...new Set(msg.sources.map((s) => s.page))].join(", ")}
              </button>
            )}
            {msg.metrics && (
              <div className="ml-auto flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1" title="Time to first word"><Timer className="size-3" />{msg.metrics.firstTokenS.toFixed(2)} s</span>
                <span className="flex items-center gap-1" title="Writing speed"><Zap className="size-3" />{msg.metrics.tokensPerS} tok/s</span>
                <span className="flex items-center gap-1" title="Total time"><Gauge className="size-3" />{msg.metrics.totalS} s</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SourcesPanel({ msg }: { msg?: Message }) {
  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l bg-sidebar/50">
      <div data-tauri-drag-region className="flex h-14 shrink-0 items-center border-b px-5 text-[13px] font-medium">
        Sources
        {msg?.sources && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{msg.sources.length}</span>}
      </div>
      <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {msg?.sources?.length ? (
          msg.sources.map((s, i) => (
            <div key={i} className="rounded-xl border bg-surface p-3.5">
              <div className="flex items-center gap-2 text-[11.5px]">
                <span className="rounded-md bg-brand/15 px-1.5 py-0.5 font-mono font-medium text-brand">p. {s.page}</span>
                <span className="truncate text-muted-foreground">{s.doc}</span>
              </div>
              <p className="mt-2 line-clamp-6 text-[12.5px] leading-relaxed text-foreground/80">{s.text}</p>
              <div className="mt-2 font-mono text-[10.5px] text-muted-foreground">
                #{i + 1} · chunk {s.chunk} · meaning score {s.score.toFixed(3)}
              </div>
            </div>
          ))
        ) : (
          <div className="mt-10 px-4 text-center text-[12.5px] leading-relaxed text-muted-foreground">
            The passages used for an answer appear here, with their page numbers.
          </div>
        )}
      </div>
    </aside>
  );
}

function EmptyState({ docName, onAsk }: { docName: string; onAsk: (q: string) => void }) {
  const examples = ["Summarize this document in 5 bullet points", "What are the key numbers in this document?", "Explain the main method in simple words"];
  return (
    <div className="mx-auto flex max-w-[560px] flex-col items-center px-8 pt-24 text-center">
      <BrandMark className="size-10" />
      <h2 className="mt-5 font-serif text-[30px] leading-tight">Ask about {docName.replace(/\.pdf$/i, "")}</h2>
      <p className="mt-2 text-[13.5px] text-muted-foreground">Answers are written by a local model from the passages it finds in your document.</p>
      <div className="mt-6 w-full space-y-2">
        {examples.map((e) => (
          <button key={e} onClick={() => onAsk(e)} className="w-full rounded-xl border bg-surface/70 px-4 py-3 text-left text-[13px] transition hover:border-brand/30 hover:bg-surface">
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
