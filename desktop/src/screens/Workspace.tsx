import { useEffect, useRef, useState, type ReactNode } from "react";
import { Boxes, Check, Copy, FileText, Gauge, Plus, Quote, Search, Timer, TriangleAlert, Upload, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { docTitle, unitShort } from "@/lib/format";
import { api, askStream } from "@/lib/backend";
import { useData } from "@/lib/data";
import { getPrefs } from "@/lib/prefs";
import type { Chat, Message } from "@/lib/types";
import { Composer } from "@/components/app/Composer";
import { BrandMark, type Page } from "@/components/app/common";
import { Markdown } from "@/components/app/Markdown";

type Props = {
  chatId: string | null;
  onChatCreated: (id: string | null) => void;
  docId: string | null;
  onDocChange: (id: string) => void;
  pendingQuestion: { id: number; text: string } | null;
  onPendingConsumed: () => void;
  onNewChat: () => void;
  onNavigate: (p: Page) => void;
};

export function Workspace({ chatId, onChatCreated, docId, onDocChange, pendingQuestion, onPendingConsumed, onNewChat, onNavigate }: Props) {
  const { docs, chats, loaded, aiReady, backend, reloadChats } = useData();
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const ownChat = useRef<string | null>(null); // chat created by our own question: don't reload it mid-answer
  const handledPending = useRef<number | null>(null); // each Home question is asked exactly once
  const currentStream = useRef<string | null>(null); // only the latest answer may change the screen

  // Another chat was opened: load its messages. A running answer keeps going in the
  // background (the backend saves it), it just no longer shows here.
  const shownChat = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (backend.status !== "ready" || chatId === shownChat.current) return; // nothing changed
    shownChat.current = chatId;
    if (chatId && chatId === ownChat.current) return;
    currentStream.current = null;
    setStreamingId(null);
    setSelected(null);
    if (!chatId) {
      setMessages([]);
      return;
    }
    api<Chat>(`/chats/${chatId}`)
      .then((c) => setMessages(c.messages))
      .catch(() => onChatCreated(null)); // deleted meanwhile
  }, [chatId, backend.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // The open chat was deleted (for example with its document): start fresh.
  useEffect(() => {
    if (loaded && chatId && !streamingId && !chats.some((c) => c.id === chatId)) onChatCreated(null);
  }, [chats]); // eslint-disable-line react-hooks/exhaustive-deps

  // A question asked on the Home screen.
  useEffect(() => {
    if (pendingQuestion && docId && aiReady && handledPending.current !== pendingQuestion.id) {
      handledPending.current = pendingQuestion.id;
      ask(pendingQuestion.text);
      onPendingConsumed();
    }
  }, [pendingQuestion, docId, aiReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: streamingId ? "auto" : "smooth" });
  }, [messages, streamingId]);

  const update = (id: string, patch: (m: Message) => Partial<Message>) =>
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch(m) } : m)));

  async function ask(question: string) {
    if (!docId) return;
    const id = crypto.randomUUID();
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", text: question }, { id, role: "assistant", text: "" }]);
    setStreamingId(id);
    setSelected(id);
    currentStream.current = id;
    const controller = new AbortController();
    abort.current = controller;
    try {
      await askStream(
        { doc_id: docId, question, chat_id: chatId, k: getPrefs().passages },
        (e) => {
          if (e.type === "chat") {
            if (e.chat_id !== chatId && currentStream.current === id) {
              ownChat.current = e.chat_id;
              onChatCreated(e.chat_id);
            }
            reloadChats();
          } else if (e.type === "sources") update(id, () => ({ sources: e.sources }));
          else if (e.type === "token") update(id, (m) => ({ text: m.text + e.text }));
          else if (e.type === "done") update(id, () => ({ text: e.text, metrics: e.metrics }));
          else if (e.type === "error") update(id, () => ({ error: e.message }));
        },
        controller.signal,
      );
    } catch (err) {
      if (controller.signal.aborted) update(id, (m) => ({ text: m.text ? m.text + " …" : "", error: m.text ? undefined : "Stopped" }));
      else update(id, () => ({ error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setStreamingId((s) => (s === id ? null : s));
      if (currentStream.current === id) ownChat.current = null;
      reloadChats();
    }
  }

  const assistantMsgs = messages.filter((m) => m.role === "assistant");
  const focus = messages.find((m) => m.id === selected) ?? assistantMsgs[assistantMsgs.length - 1];
  const doc = docs.find((d) => d.id === docId);
  const chat = chats.find((c) => c.id === chatId);
  const hasDocs = docs.some((d) => d.status === "indexed");

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 border-b px-6">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-medium">{chat?.title ?? "New conversation"}</div>
            <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <FileText className="size-3" /> {doc?.name ?? "No document selected"}
            </div>
          </div>
          <button onClick={onNewChat} className="ml-auto flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] transition hover:bg-accent">
            <Plus className="size-3.5" /> New chat
          </button>
        </header>

        <div ref={scroller} className="thin-scroll min-h-0 flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            !loaded ? null : !aiReady ? (
              <Blocker icon={<Boxes className="size-5" />} title="Download the AI model first" text="The 4-bit Qwen model and the search model are needed to answer. They download once, then work offline." action="Open Models" onClick={() => onNavigate("models")} />
            ) : !hasDocs ? (
              <Blocker icon={<Upload className="size-5" />} title="Import a document first" text="Answers come only from your documents. Import one and it is indexed on this computer in a few seconds." action="Open Documents" onClick={() => onNavigate("library")} />
            ) : (
              <EmptyState docName={doc?.name ?? ""} onAsk={ask} />
            )
          ) : (
            <div className="mx-auto max-w-[760px] space-y-7 px-8 py-8">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[80%] rounded-2xl rounded-br-md bg-secondary px-4 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap">{m.text}</div>
                  </div>
                ) : (
                  <AssistantMessage key={m.id} msg={m} docName={doc?.name ?? ""} streaming={m.id === streamingId} selected={focus?.id === m.id} onSelect={() => setSelected(m.id)} />
                ),
              )}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-[760px] px-8 pb-5">
          <Composer
            docId={docId}
            onDocChange={onDocChange}
            onSend={ask}
            busy={!!streamingId}
            onStop={() => abort.current?.abort()}
            disabled={!aiReady}
          />
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Answers come only from your document, on this computer. Check important facts in the sources.
          </p>
        </div>
      </div>

      <SourcesPanel msg={focus} docName={doc?.name ?? ""} streaming={focus?.id === streamingId} />
    </div>
  );
}

function AssistantMessage({ msg, docName, streaming, selected, onSelect }: { msg: Message; docName: string; streaming: boolean; selected: boolean; onSelect: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(msg.text.replace(/\*\*/g, "").replace(/(^|\s)\*([^*\n]+)\*/g, "$1$2"));
    setCopied(true);
    toast.success("Answer copied");
    setTimeout(() => setCopied(false), 1500);
  }

  const waiting = streaming && !msg.text;
  return (
    <div className="flex gap-3.5">
      <BrandMark className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0 flex-1">
        {waiting && (
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Search className="size-3.5 animate-pulse" />
            {msg.sources ? "Reading the passages…" : "Searching your document…"}
          </div>
        )}
        {msg.text && (
          <div className={cn("answer text-[14.5px] leading-[1.7] text-foreground/90", streaming && "stream-caret")}>
            <Markdown text={msg.text} />
          </div>
        )}
        {msg.error && (
          <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-bad">
            <TriangleAlert className="size-3.5" /> {msg.error}
          </div>
        )}
        {!streaming && (msg.text || msg.sources) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            {msg.text && (
              <button onClick={copy} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted-foreground transition hover:bg-accent hover:text-foreground">
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
              </button>
            )}
            {!!msg.sources?.length && (
              <button
                onClick={onSelect}
                className={cn("flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition hover:bg-accent hover:text-foreground", selected ? "text-brand" : "text-muted-foreground")}
              >
                <Quote className="size-3.5" /> {msg.sources.length} {msg.sources.length === 1 ? "source" : "sources"} · {unitShort(docName)} {[...new Set(msg.sources.map((s) => s.page))].sort((a, b) => a - b).join(", ")}
              </button>
            )}
            {msg.metrics && (
              <div className="ml-auto flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1" title={`Time to first word${msg.metrics.model_load_s ? ` (+${msg.metrics.model_load_s} s to load the model)` : ""}`}>
                  <Timer className="size-3" />
                  {msg.metrics.first_token_s.toFixed(2)} s
                </span>
                <span className="flex items-center gap-1" title="Writing speed">
                  <Zap className="size-3" />
                  {msg.metrics.tokens_per_s} tok/s
                </span>
                <span className="flex items-center gap-1" title={`Total time · ${msg.metrics.model}`}>
                  <Gauge className="size-3" />
                  {msg.metrics.total_s} s
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SourcesPanel({ msg, docName, streaming }: { msg?: Message; docName: string; streaming: boolean }) {
  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l bg-sidebar/50">
      <div data-tauri-drag-region className="flex h-14 shrink-0 items-center border-b px-5 text-[13px] font-medium">
        Sources
        {!!msg?.sources?.length && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{msg.sources.length}</span>}
      </div>
      <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {msg?.sources?.length ? (
          msg.sources.map((s, i) => (
            <div key={i} className="rounded-xl border bg-surface p-3.5 animate-in fade-in-0">
              <div className="flex items-center gap-2 text-[11.5px]">
                <span className="rounded-md bg-brand/15 px-1.5 py-0.5 font-mono font-medium text-brand">{unitShort(docName)} {s.page}</span>
                <span className="truncate text-muted-foreground">{docName}</span>
              </div>
              <p className="mt-2 line-clamp-6 text-[12.5px] leading-relaxed text-foreground/80">{s.text}</p>
              <div className="mt-2 font-mono text-[10.5px] text-muted-foreground">
                #{i + 1} · chunk {s.chunk} · meaning score {s.score.toFixed(3)}
              </div>
            </div>
          ))
        ) : (
          <div className="mt-10 px-4 text-center text-[12.5px] leading-relaxed text-muted-foreground">
            {streaming ? "Searching…" : "The passages used for an answer appear here, with their page numbers."}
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
      <h2 className="mt-5 font-serif text-[30px] leading-tight">Ask about {docTitle(docName)}</h2>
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

function Blocker({ icon, title, text, action, onClick }: { icon: ReactNode; title: string; text: string; action: string; onClick: () => void }) {
  return (
    <div className="mx-auto flex max-w-[460px] flex-col items-center px-8 pt-28 text-center">
      <div className="grid size-12 place-items-center rounded-2xl border bg-surface text-muted-foreground">{icon}</div>
      <h2 className="mt-5 font-serif text-[28px] leading-tight">{title}</h2>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{text}</p>
      <button onClick={onClick} className="mt-6 h-9 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition hover:opacity-90">
        {action}
      </button>
    </div>
  );
}
