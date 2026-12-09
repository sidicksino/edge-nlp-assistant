import { useState } from "react";
import { Boxes, CircleCheck, Download, HardDrive, LoaderCircle, Trash2, TriangleAlert, WifiOff, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useData } from "@/lib/data";
import { usePrefs } from "@/lib/prefs";
import { BENCHMARK, formatBytes } from "@/lib/format";
import type { Model } from "@/lib/types";
import { PageHeader, Panel, SectionTitle, StatusDot } from "@/components/app/common";

const NOTES: Record<string, string> = {
  q4: "Recommended · smallest and fastest",
  q8: "Closer to the original, needs more memory",
  emb: "Required · finds the passages that match a question",
  stt: "Optional · turns your spoken question into text, offline",
};

export function Models() {
  const { models, storage, downloadModel, cancelDownload, setActiveModel, deleteModel } = useData();
  const { offline } = usePrefs();

  const llms = models.filter((m) => m.kind === "llm");
  const helpers = models.filter((m) => m.kind !== "llm");
  const total = storage ? storage.models_bytes + storage.documents_bytes : 0;

  return (
    <div className="mx-auto max-w-[1080px] px-10 py-10">
      <PageHeader title="Models" subtitle="Quantized by us from the original Qwen2.5-1.5B-Instruct with llama.cpp. Downloaded once, then used offline." />

      {offline && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-[12.5px] text-warn">
          <WifiOff className="size-4" /> Offline mode is on (Settings): downloads are paused.
        </div>
      )}

      {storage && (
        <Panel className="p-5">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <HardDrive className="size-4 text-muted-foreground" /> SINO Edge uses {formatBytes(total)}
            <span className="ml-auto font-mono text-[12px] font-normal text-muted-foreground">{formatBytes(storage.free_bytes)} free on disk</span>
          </div>
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-secondary">
            {total > 0 && (
              <>
                <div className="bg-chart-1" style={{ width: `${(storage.models_bytes / total) * 100}%` }} title="Models" />
                <div className="bg-chart-2" style={{ width: `${Math.max(1, (storage.documents_bytes / total) * 100)}%` }} title="Documents and index" />
              </>
            )}
          </div>
          <div className="mt-3 flex gap-6 text-[12px] text-muted-foreground">
            <Legend className="bg-chart-1" label="Models" value={formatBytes(storage.models_bytes)} />
            <Legend className="bg-chart-2" label="Documents & index" value={formatBytes(storage.documents_bytes)} />
          </div>
        </Panel>
      )}

      <div className="mt-8">
        <SectionTitle>Language models</SectionTitle>
        <div className="grid grid-cols-2 gap-4">
          {llms.map((m) => (
            <ModelCard
              key={m.id}
              m={m}
              offline={offline}
              onDownload={() => downloadModel(m.id)}
              onCancel={() => cancelDownload(m.id)}
              onActivate={() => setActiveModel(m.id)}
              onDelete={() => deleteModel(m.id)}
            />
          ))}
        </div>
      </div>

      <div className="mt-8">
        <SectionTitle>Helper models</SectionTitle>
        <div className="grid grid-cols-2 gap-4">
          {helpers.map((m) => (
            <ModelCard
              key={m.id}
              m={m}
              offline={offline}
              onDownload={() => downloadModel(m.id)}
              onCancel={() => cancelDownload(m.id)}
              onDelete={m.kind === "speech" ? () => deleteModel(m.id) : undefined}
            />
          ))}
        </div>
      </div>

      <p className="mt-8 text-[12px] leading-relaxed text-muted-foreground">
        Memory and speed are typical values from our tests; your computer may be faster or slower. The Performance screen shows the real numbers on this computer.
        {storage && <span className="mt-1 block font-mono text-[11px]">{storage.models_dir}</span>}
      </p>
    </div>
  );
}

function Legend({ className, label, value }: { className: string; label: string; value: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2 rounded-full", className)} /> {label} <span className="font-mono text-foreground/80">{value}</span>
    </span>
  );
}

type CardProps = { m: Model; offline: boolean; onDownload?: () => void; onCancel?: () => void; onActivate?: () => void; onDelete?: () => void };

function ModelCard({ m, offline, onDownload, onCancel, onActivate, onDelete }: CardProps) {
  const [confirm, setConfirm] = useState(false);
  const isLlm = m.kind === "llm";
  const isVoice = m.kind === "speech";
  const bench = BENCHMARK[m.quant];
  const inUse = m.active && m.installed;
  const pct = m.download ? Math.floor((m.download.done / Math.max(1, m.download.total)) * 100) : 0;

  return (
    <Panel className={cn("flex flex-col p-5", inUse && "border-brand/40 ring-1 ring-brand/20")}>
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl border bg-secondary">
          <Boxes className={cn("size-5", inUse ? "text-brand" : "text-muted-foreground")} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{m.name}</div>
          <div className="mt-0.5 text-[12px] text-muted-foreground">{NOTES[m.id]}</div>
        </div>
        <StateBadge m={m} />
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2">
        <Spec label="Quantization" value={m.quant} sub={m.bits} />
        <Spec label="File size" value={formatBytes(m.size_bytes)} />
        <Spec label="Memory" value={bench ? `${(bench.memoryMb / 1000).toFixed(2)} GB` : "—"} />
        <Spec
          label={isLlm ? "Writing" : isVoice ? "Speed" : "Vectors"}
          value={isLlm ? `${bench?.tokensPerS ?? "—"} tok/s` : isVoice ? "~0.3 s" : "384-dim"}
          sub={isVoice ? "per question" : undefined}
        />
      </div>

      {m.download && (
        <div className="mt-4">
          <div className="flex justify-between font-mono text-[11.5px] text-muted-foreground">
            <span>
              {m.download.checking ? "Checking the file…" : `Downloading… ${formatBytes(m.download.done)} / ${formatBytes(m.download.total)}`}
            </span>
            <span>{m.download.checking ? "" : `${pct}%`}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {m.download_error && !m.download && (
        <div className="mt-3 flex items-center gap-1.5 text-[12px] text-bad">
          <TriangleAlert className="size-3.5" /> {m.download_error}
        </div>
      )}

      <div className="mt-4 flex min-h-8 items-center gap-2">
        {!m.installed && !m.download && (
          <button
            onClick={onDownload}
            disabled={offline}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:opacity-90 disabled:opacity-40"
          >
            <Download className="size-3.5" /> {m.download_error ? "Try again" : `Download ${formatBytes(m.size_bytes)}`}
          </button>
        )}
        {m.download && (
          <button onClick={onCancel} className="flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] hover:bg-accent">
            <X className="size-3.5" /> Cancel
          </button>
        )}
        {isVoice && m.installed && !confirm && (
          <button onClick={() => setConfirm(true)} className="flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] text-muted-foreground hover:bg-bad/10 hover:text-bad">
            <Trash2 className="size-3.5" /> Delete
          </button>
        )}
        {isLlm && m.installed && !m.active && !confirm && (
          <>
            <button onClick={onActivate} className="flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:opacity-90">
              Use this model
            </button>
            <button onClick={() => setConfirm(true)} className="flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] text-muted-foreground hover:bg-bad/10 hover:text-bad">
              <Trash2 className="size-3.5" /> Delete
            </button>
          </>
        )}
        {confirm && (
          <>
            <span className="text-[12.5px] text-muted-foreground">Delete {formatBytes(m.size_bytes)}?</span>
            <button onClick={() => setConfirm(false)} className="h-8 rounded-lg px-2.5 text-[12.5px] text-muted-foreground hover:bg-accent">
              Keep
            </button>
            <button
              onClick={() => {
                setConfirm(false);
                onDelete?.();
              }}
              className="h-8 rounded-lg bg-bad/15 px-2.5 text-[12.5px] font-medium text-bad hover:bg-bad/25"
            >
              Delete
            </button>
          </>
        )}
        {inUse && <span className="text-[12px] text-muted-foreground">{isLlm ? (m.loaded ? "Loaded · used for every answer" : "Used for every answer · loads with the first question") : "Used for every search"}</span>}
        {!isLlm && m.installed && !confirm && (
          <span className="text-[12px] text-muted-foreground">{isVoice ? "Used for voice questions" : "Used for every search"}</span>
        )}
      </div>
    </Panel>
  );
}

function Spec({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-secondary/60 px-2.5 py-2">
      <div className="text-[10.5px] text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-mono text-[13px] tabular-nums">{value}</div>
      {sub && <div className="text-[10.5px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function StateBadge({ m }: { m: Model }) {
  const state = m.download ? "downloading" : !m.installed ? "available" : m.active && m.kind === "llm" ? "active" : "installed";
  const map = {
    active: { label: "In use", cls: "bg-brand/15 text-brand", icon: <StatusDot tone="good" pulse /> },
    installed: { label: "Installed", cls: "bg-good/12 text-good", icon: <CircleCheck className="size-3" /> },
    available: { label: "Not downloaded", cls: "bg-secondary text-muted-foreground", icon: <Download className="size-3" /> },
    downloading: { label: "Downloading", cls: "bg-warn/15 text-warn", icon: <LoaderCircle className="size-3 animate-spin" /> },
  }[state];
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium", map.cls)}>
      {map.icon}
      {map.label}
    </span>
  );
}
