import type { ReactNode } from "react";
import { ArrowRight, BookOpenText, Calculator, FileText, GitCompareArrows, Lightbulb, Upload, WifiOff, Zap, MemoryStick, Timer } from "lucide-react";
import { chats, documents, models, suggestions, user } from "@/data/sample";
import { Composer } from "@/components/app/Composer";
import { BrandMark, Panel, SampleBadge, SectionTitle, StatusDot, type Page } from "@/components/app/common";

const SUGGESTION_ICONS = { summary: BookOpenText, number: Calculator, explain: Lightbulb, compare: GitCompareArrows };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

type Props = {
  docId: string;
  onDocChange: (id: string) => void;
  onAsk: (q: string) => void;
  onOpenChat: (id: string) => void;
  onNavigate: (p: Page) => void;
};

export function Home({ docId, onDocChange, onAsk, onOpenChat, onNavigate }: Props) {
  const active = models.find((m) => m.state === "active")!;
  const indexed = documents.filter((d) => d.status === "indexed");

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
          {greeting()}, {user.name}.
          <br />
          <span className="text-muted-foreground">What should we read today?</span>
        </h1>

        <div className="mt-8">
          <Composer large docId={docId} onDocChange={onDocChange} onSend={onAsk} />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {suggestions.map((s) => {
            const Icon = SUGGESTION_ICONS[s.icon];
            return (
              <button
                key={s.label}
                onClick={() => onAsk(s.label)}
                className="flex h-8 items-center gap-2 rounded-full border bg-surface/70 px-3 text-[12.5px] text-foreground/90 backdrop-blur transition hover:border-brand/40 hover:bg-surface"
              >
                <Icon className="size-3.5 text-muted-foreground" />
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Device status */}
        <div className="mt-12 grid grid-cols-4 gap-3">
          <StatusTile icon={<WifiOff className="size-4" />} label="Internet" value="Not needed" tone="good" hint="All AI runs on this computer" />
          <StatusTile icon={<Zap className="size-4" />} label="Model" value={`${active.quant} ready`} tone="good" hint={`Qwen 2.5 · ${active.sizeGb} GB`} />
          <StatusTile icon={<MemoryStick className="size-4" />} label="Model memory" value={`${(active.memoryMb! / 1000).toFixed(2)} GB`} hint="CPU only · 8 threads" />
          <StatusTile icon={<Timer className="size-4" />} label="Writing speed" value={`${active.speed} tok/s`} hint="Measured on this Mac" />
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
              {chats.slice(0, 4).map((c) => (
                <button key={c.id} onClick={() => onOpenChat(c.id)} className="group rounded-2xl border bg-surface/70 p-4 text-left transition hover:border-brand/30 hover:bg-surface">
                  <div className="truncate text-[13.5px] font-medium">{c.title}</div>
                  <div className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">{c.preview}</div>
                  <div className="mt-3 text-[11px] text-muted-foreground">{c.updated}</div>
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
              {documents.slice(0, 4).map((d) => (
                <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary">
                    <FileText className="size-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{d.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {d.status === "indexing" ? `Indexing… ${d.progress}%` : `${d.pages} pages · ${d.chunks} chunks`}
                    </div>
                  </div>
                  <StatusDot tone={d.status === "indexed" ? "good" : d.status === "indexing" ? "warn" : "bad"} pulse={d.status === "indexing"} />
                </div>
              ))}
              <button onClick={() => onNavigate("library")} className="flex w-full items-center gap-2 px-4 py-3 text-[13px] text-muted-foreground transition hover:bg-accent hover:text-foreground">
                <Upload className="size-4" /> Import a PDF
              </button>
            </Panel>
            <div className="mt-2 text-[11px] text-muted-foreground">{indexed.length} documents ready to answer questions</div>
          </div>
        </div>

        <div className="mt-10 flex justify-center">
          <SampleBadge />
        </div>
      </div>
    </div>
  );
}

function StatusTile({ icon, label, value, hint, tone }: { icon: ReactNode; label: string; value: string; hint: string; tone?: "good" }) {
  return (
    <Panel className="p-4">
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        {icon}
        {label}
        {tone && <span className="ml-auto"><StatusDot tone={tone} /></span>}
      </div>
      <div className="mt-2 text-[17px] font-medium tracking-tight">{value}</div>
      <div className="mt-0.5 text-[11.5px] text-muted-foreground">{hint}</div>
    </Panel>
  );
}
