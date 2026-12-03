import { useEffect, useState } from "react";
import { Boxes, CircleCheck, Download, HardDrive, LoaderCircle, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { models as initialModels, storage, type ModelInfo } from "@/data/sample";
import { PageHeader, Panel, SampleBadge, SectionTitle, StatusDot } from "@/components/app/common";

export function Models() {
  const [models, setModels] = useState<ModelInfo[]>(initialModels);

  // Simulated download progress until real downloads exist (Phase 7).
  useEffect(() => {
    const t = window.setInterval(() => {
      setModels((ms) =>
        ms.map((m) => {
          if (m.state !== "downloading") return m;
          const p = Math.min(100, (m.progress ?? 0) + 3);
          if (p >= 100) {
            toast.success(`${m.quant} downloaded`, { description: "Available offline from now on." });
            return { ...m, state: "installed", progress: undefined };
          }
          return { ...m, progress: p };
        }),
      );
    }, 250);
    return () => window.clearInterval(t);
  }, []);

  const set = (id: string, patch: Partial<ModelInfo>) => setModels((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  function activate(id: string) {
    setModels((ms) => ms.map((m) => (m.role !== "Language model" ? m : m.id === id ? { ...m, state: "active" } : m.state === "active" ? { ...m, state: "installed" } : m)));
    toast.success("Model switched", { description: "It loads in about 1–2 seconds." });
  }

  const llms = models.filter((m) => m.role === "Language model");
  const helpers = models.filter((m) => m.role !== "Language model");
  const modelsGb = models.filter((m) => m.state === "active" || m.state === "installed").reduce((s, m) => s + m.sizeGb, 0);
  const total = modelsGb + storage.docsGb + storage.appGb; // SINO Edge's own space

  return (
    <div className="mx-auto max-w-[1080px] px-10 py-10">
      <PageHeader title="Models" subtitle="Quantized by us from the original Qwen2.5-1.5B-Instruct with llama.cpp. Downloaded once, then used offline." actions={<SampleBadge />} />

      <Panel className="p-5">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <HardDrive className="size-4 text-muted-foreground" /> SINO Edge uses {total.toFixed(2)} GB
          <span className="ml-auto font-mono text-[12px] font-normal text-muted-foreground">{storage.freeGb} GB free on disk</span>
        </div>
        <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          <div className="bg-chart-1" style={{ width: `${(modelsGb / total) * 100}%` }} title="Models" />
          <div className="bg-chart-2" style={{ width: `${Math.max(1, (storage.docsGb / total) * 100)}%` }} title="Documents and index" />
          <div className="bg-chart-3" style={{ width: `${(storage.appGb / total) * 100}%` }} title="App" />
        </div>
        <div className="mt-3 flex gap-6 text-[12px] text-muted-foreground">
          <Legend className="bg-chart-1" label="Models" value={`${modelsGb.toFixed(2)} GB`} />
          <Legend className="bg-chart-2" label="Documents & index" value={`${(storage.docsGb * 1000).toFixed(0)} MB`} />
          <Legend className="bg-chart-3" label="App" value={`${(storage.appGb * 1000).toFixed(0)} MB`} />
        </div>
      </Panel>

      <div className="mt-8">
        <SectionTitle>Language models</SectionTitle>
        <div className="grid grid-cols-2 gap-4">
          {llms.map((m) => (
            <ModelCard
              key={m.id}
              m={m}
              onDownload={() => set(m.id, { state: "downloading", progress: 0 })}
              onCancel={() => set(m.id, { state: "available", progress: undefined })}
              onActivate={() => activate(m.id)}
              onDelete={() => {
                set(m.id, { state: "available" });
                toast(`${m.quant} deleted`, { description: `${m.sizeGb} GB freed.` });
              }}
            />
          ))}
        </div>
      </div>

      <div className="mt-8">
        <SectionTitle>Helper models</SectionTitle>
        <div className="grid grid-cols-2 gap-4">
          {helpers.map((m) => (
            <ModelCard key={m.id} m={m} />
          ))}
        </div>
      </div>

      <p className="mt-8 text-[12px] leading-relaxed text-muted-foreground">
        Benchmark on Apple M1 Pro, CPU only, 8 threads, 10 test questions (results.csv). The original 16-bit model (3.1 GB) is not offered in the app; it gave the same accuracy as 4-bit with 2.4× more memory.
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

function ModelCard({ m, onDownload, onCancel, onActivate, onDelete }: { m: ModelInfo; onDownload?: () => void; onCancel?: () => void; onActivate?: () => void; onDelete?: () => void }) {
  const isLlm = m.role === "Language model";
  return (
    <Panel className={cn("flex flex-col p-5", m.state === "active" && "border-brand/40 ring-1 ring-brand/20")}>
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl border bg-secondary">
          <Boxes className={cn("size-5", m.state === "active" ? "text-brand" : "text-muted-foreground")} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14px] font-medium">{m.name}</span>
          </div>
          <div className="mt-0.5 text-[12px] text-muted-foreground">{m.note}</div>
        </div>
        <StateBadge m={m} />
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2">
        <Spec label="Quantization" value={m.quant} sub={m.bits} />
        <Spec label="File size" value={m.sizeGb < 1 ? `${Math.round(m.sizeGb * 1000)} MB` : `${m.sizeGb} GB`} />
        <Spec label="Memory" value={m.memoryMb ? `${(m.memoryMb / 1000).toFixed(2)} GB` : "—"} />
        <Spec label={isLlm ? "Writing" : "Vectors"} value={isLlm ? `${m.speed} tok/s` : "384-dim"} />
      </div>

      {m.state === "downloading" && (
        <div className="mt-4">
          <div className="flex justify-between font-mono text-[11.5px] text-muted-foreground">
            <span>Downloading… {((m.sizeGb * (m.progress ?? 0)) / 100).toFixed(2)} / {m.sizeGb} GB</span>
            <span>{m.progress}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${m.progress}%` }} />
          </div>
        </div>
      )}

      {isLlm && (
        <div className="mt-4 flex gap-2">
          {m.state === "available" && (
            <button onClick={onDownload} className="flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:opacity-90">
              <Download className="size-3.5" /> Download {m.sizeGb} GB
            </button>
          )}
          {m.state === "downloading" && (
            <button onClick={onCancel} className="flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] hover:bg-accent">
              <X className="size-3.5" /> Cancel
            </button>
          )}
          {m.state === "installed" && (
            <>
              <button onClick={onActivate} className="flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:opacity-90">
                Use this model
              </button>
              <button onClick={onDelete} className="flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] text-muted-foreground hover:bg-bad/10 hover:text-bad">
                <Trash2 className="size-3.5" /> Delete
              </button>
            </>
          )}
          {m.state === "active" && <span className="flex h-8 items-center text-[12px] text-muted-foreground">Loaded in 1.31 s · used for every answer</span>}
        </div>
      )}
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

function StateBadge({ m }: { m: ModelInfo }) {
  const map = {
    active: { label: "In use", cls: "bg-brand/15 text-brand", icon: <StatusDot tone="good" pulse /> },
    installed: { label: "Installed", cls: "bg-good/12 text-good", icon: <CircleCheck className="size-3" /> },
    available: { label: "Not downloaded", cls: "bg-secondary text-muted-foreground", icon: <Download className="size-3" /> },
    downloading: { label: "Downloading", cls: "bg-warn/15 text-warn", icon: <LoaderCircle className="size-3 animate-spin" /> },
  }[m.state];
  return <span className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium", map.cls)}>{map.icon}{map.label}</span>;
}
