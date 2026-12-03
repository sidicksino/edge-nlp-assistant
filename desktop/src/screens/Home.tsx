import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, BookOpenText, Calculator, FileText, Lightbulb, ListChecks, Upload, WifiOff, Zap, MemoryStick, Timer } from "lucide-react";
import { greeting, usePrefs } from "@/lib/prefs";
import { api } from "@/lib/backend";
import { useData } from "@/lib/data";
import type { Metrics, Stats } from "@/lib/types";
import { BENCHMARK, formatBytes, timeAgo, unitWord } from "@/lib/format";
import { Composer } from "@/components/app/Composer";
import { BrandMark, Panel, SectionTitle, StatusDot, type Page } from "@/components/app/common";

const SUGGESTIONS = [
  { icon: BookOpenText, label: "Summarize this document in 5 bullet points" },
  { icon: Calculator, label: "What are the key numbers and dates?" },
  { icon: Lightbulb, label: "Explain the main method in simple words" },
  { icon: ListChecks, label: "What are the main conclusions?" },
];


type Props = {
  docId: string | null;
  onDocChange: (id: string) => void;
  onAsk: (q: string) => void;
  onOpenChat: (id: string) => void;
  onNavigate: (p: Page) => void;
};

export function Home({ docId, onDocChange, onAsk, onOpenChat, onNavigate }: Props) {
  const { docs, chats, activeModel, aiReady } = useData();
  const { name } = usePrefs();
  const indexed = docs.filter((d) => d.status === "indexed");
  const bench = activeModel ? BENCHMARK[activeModel.quant] : undefined;

  // Numbers measured on THIS computer (Mac or PC), not our test laptop.
  const [stats, setStats] = useState<Stats | null>(null);
  const [speeds, setSpeeds] = useState<number[]>([]);
  useEffect(() => {
    if (!aiReady) return;
    api<Stats>("/stats").then(setStats).catch(() => {});
    api<Metrics[]>("/answers?limit=10")
      .then((a) => setSpeeds(a.map((x) => x.tokens_per_s).filter((v) => v > 0)))
      .catch(() => {});
  }, [aiReady, chats.length]);
  const memoryGb = stats?.model_loaded ? stats.memory_mb / 1000 : bench ? bench.memoryMb / 1000 : null;
  const speed = speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : null;
  const canAsk = aiReady && !!docId;

  return (
    <div className="relative min-h-full">
      {/* Aurora + halftone behind the greeting */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px]">
        <div className="aurora absolute inset-0" />
        <div className="halftone absolute inset-0" />
      </div>

      <div className="relative mx-auto max-w-[880px] px-10 pt-16 pb-12">
        <BrandMark className="size-9" />
        <h1 className="mt-5 font-serif text-[44px] leading-[1.1] tracking-[-0.015em]">
          {greeting()}{name ? `, ${name}` : ""}.
          <br />
          <span className="text-muted-foreground">What should we read today?</span>
        </h1>

        <div className="mt-8">
          <Composer large docId={docId} onDocChange={onDocChange} onSend={onAsk} disabled={!aiReady} />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTIONS.map(({ icon: Icon, label }) => (
            <button
              key={label}
              onClick={() => onAsk(label)}
              disabled={!canAsk}
              className="flex h-8 items-center gap-2 rounded-full border bg-surface/70 px-3 text-[12.5px] text-foreground/90 backdrop-blur transition hover:border-brand/40 hover:bg-surface disabled:opacity-50"
            >
              <Icon className="size-3.5 text-muted-foreground" />
              {label}
            </button>
          ))}
        </div>

        {/* Device status */}
        <div className="mt-12 grid grid-cols-4 gap-3">
          <StatusTile icon={<WifiOff className="size-4" />} label="Internet" value="Not needed" tone="good" hint="All AI runs on this computer" />
          <StatusTile
            icon={<Zap className="size-4" />}
            label="Model"
            value={aiReady ? `${activeModel?.quant} ready` : "Not downloaded"}
            tone={aiReady ? "good" : "warn"}
            hint={aiReady ? `Qwen 2.5 · ${formatBytes(activeModel!.size_bytes)}` : "Open Models to download"}
            onClick={aiReady ? undefined : () => onNavigate("models")}
          />
          <StatusTile icon={<MemoryStick className="size-4" />} label="Model memory" value={memoryGb != null ? `${memoryGb.toFixed(2)} GB` : "—"} hint={stats ? `CPU only · ${stats.threads} threads` : "CPU only"} />
          <StatusTile icon={<Timer className="size-4" />} label="Writing speed" value={speed != null ? `${speed.toFixed(1)} tok/s` : "—"} hint={speed != null ? `Your last ${speeds.length} answers` : "Measured after your first answer"} />
        </div>

        <div className="mt-10 grid grid-cols-5 gap-6">
          <div className="col-span-3">
            <SectionTitle
              action={
                <button onClick={() => onNavigate("workspace")} className="flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
                  All chats <ArrowRight className="size-3" />
                </button>
              }
            >
              Recent conversations
            </SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              {chats.length === 0 && (
                <div className="col-span-2 rounded-2xl border border-dashed p-6 text-center text-[12.5px] text-muted-foreground">
                  No conversations yet. Ask your first question above.
                </div>
              )}
              {chats.slice(0, 4).map((c) => (
                <button key={c.id} onClick={() => onOpenChat(c.id)} className="group rounded-2xl border bg-surface/70 p-4 text-left transition hover:border-brand/30 hover:bg-surface">
                  <div className="truncate text-[13.5px] font-medium">{c.title}</div>
                  <div className="mt-1 line-clamp-2 min-h-[2.6em] text-[12.5px] leading-relaxed text-muted-foreground">{c.preview?.replace(/\*\*/g, "") ?? "…"}</div>
                  <div className="mt-3 truncate text-[11px] text-muted-foreground">
                    {timeAgo(c.updated)} · {c.doc_name ?? "deleted document"}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-2">
            <SectionTitle
              action={
                <button onClick={() => onNavigate("library")} className="flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
                  Library <ArrowRight className="size-3" />
                </button>
              }
            >
              Recent documents
            </SectionTitle>
            <Panel className="divide-y overflow-hidden">
              {docs.slice(0, 4).map((d) => (
                <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary">
                    <FileText className="size-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{d.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {d.status === "indexing" ? `Indexing… ${d.progress}%` : d.status === "failed" ? "Could not be indexed" : `${d.pages} ${unitWord(d.name, d.pages)} · ${d.chunks} passages`}
                    </div>
                  </div>
                  <StatusDot tone={d.status === "indexed" ? "good" : d.status === "indexing" ? "warn" : "bad"} pulse={d.status === "indexing"} />
                </div>
              ))}
              <button onClick={() => onNavigate("library")} className="flex w-full items-center gap-2 px-4 py-3 text-[13px] text-muted-foreground transition hover:bg-accent hover:text-foreground">
                <Upload className="size-4" /> Import a document
              </button>
            </Panel>
            <div className="mt-2 text-[11px] text-muted-foreground">
              {indexed.length} document{indexed.length === 1 ? "" : "s"} ready to answer questions
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}

function StatusTile({ icon, label, value, hint, tone, onClick }: { icon: ReactNode; label: string; value: string; hint: string; tone?: "good" | "warn"; onClick?: () => void }) {
  return (
    <Panel className={onClick ? "cursor-pointer p-4 transition hover:border-brand/30" : "p-4"}>
      <div onClick={onClick}>
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        {icon}
        {label}
        {tone && <span className="ml-auto"><StatusDot tone={tone} /></span>}
      </div>
      <div className="mt-2 text-[17px] font-medium tracking-tight">{value}</div>
      <div className="mt-0.5 text-[11.5px] text-muted-foreground">{hint}</div>
      </div>
    </Panel>
  );
}
