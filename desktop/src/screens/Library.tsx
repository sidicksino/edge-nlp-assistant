import { useEffect, useRef, useState, type DragEvent } from "react";
import { CircleCheck, FileText, LoaderCircle, MessageSquareText, Search, Trash2, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { documents as initialDocs, type Doc } from "@/data/sample";
import { PageHeader, Panel, SampleBadge } from "@/components/app/common";

type Filter = "all" | "indexed" | "indexing" | "failed";

export function Library({ onAsk }: { onAsk: (docId: string) => void }) {
  const [docs, setDocs] = useState<Doc[]>(initialDocs);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Simulated indexing progress until the backend does the real work (Phase 7).
  useEffect(() => {
    const t = window.setInterval(() => {
      setDocs((ds) =>
        ds.map((d) => {
          if (d.status !== "indexing") return d;
          const p = Math.min(100, (d.progress ?? 0) + 4);
          return p >= 100 ? { ...d, status: "indexed", progress: undefined, chunks: d.chunks || Math.round(d.pages * 6.6) } : { ...d, progress: p };
        }),
      );
    }, 400);
    return () => window.clearInterval(t);
  }, []);

  function addFiles(files: FileList | null) {
    const pdfs = Array.from(files ?? []).filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (!pdfs.length) {
      toast.error("Only PDF files can be imported");
      return;
    }
    const added: Doc[] = pdfs.map((f) => ({
      id: crypto.randomUUID(),
      name: f.name,
      pages: Math.max(1, Math.round(f.size / 140_000)),
      chunks: 0,
      sizeMb: +(f.size / 1e6).toFixed(1),
      added: "Just now",
      status: "indexing",
      progress: 0,
    }));
    setDocs((d) => [...added, ...d]);
    toast.success(`${added.length} PDF${added.length > 1 ? "s" : ""} added — indexing on this computer`);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  }

  function remove(id: string) {
    const d = docs.find((x) => x.id === id);
    setDocs((ds) => ds.filter((x) => x.id !== id));
    toast(`Removed ${d?.name}`, { description: "The PDF and its index were deleted from this computer." });
  }

  const shown = docs.filter((d) => (filter === "all" || d.status === filter) && d.name.toLowerCase().includes(query.toLowerCase()));
  const counts = { all: docs.length, indexed: docs.filter((d) => d.status === "indexed").length, indexing: docs.filter((d) => d.status === "indexing").length, failed: docs.filter((d) => d.status === "failed").length };

  return (
    <div className="mx-auto max-w-[1080px] px-10 py-10">
      <PageHeader
        title="Documents"
        subtitle="PDFs are read, split into passages and indexed on this computer. Nothing is uploaded."
        actions={
          <>
            <SampleBadge />
            <button onClick={() => input.current?.click()} className="flex h-9 items-center gap-2 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background transition hover:opacity-90">
              <Upload className="size-4" /> Import PDF
            </button>
          </>
        }
      />
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => addFiles(e.target.files)} />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => input.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed py-9 text-center transition",
          dragging ? "border-brand bg-brand/10" : "bg-surface/40 hover:bg-surface/70",
        )}
      >
        <div className="grid size-11 place-items-center rounded-xl border bg-surface">
          <Upload className={cn("size-5", dragging ? "text-brand" : "text-muted-foreground")} />
        </div>
        <div className="mt-3 text-[14px] font-medium">Drop PDFs here, or click to choose</div>
        <div className="mt-1 text-[12px] text-muted-foreground">Text-based PDFs · scanned images need OCR (not supported yet)</div>
      </div>

      <div className="mt-8 flex items-center gap-3">
        <div className="flex rounded-lg border bg-surface/60 p-0.5">
          {(["all", "indexed", "indexing", "failed"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn("h-7 rounded-md px-3 text-[12.5px] capitalize transition", filter === f ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {f === "all" ? "All" : f} <span className="ml-1 font-mono text-[11px] text-muted-foreground">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-72">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents"
            className="h-9 w-full rounded-lg border bg-surface/60 pr-3 pl-9 text-[13px] outline-none placeholder:text-muted-foreground focus:border-brand/40"
          />
        </div>
      </div>

      <Panel className="mt-4 overflow-hidden">
        <div className="grid grid-cols-[1fr_90px_90px_80px_120px_150px_88px] items-center border-b px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground">
          <span>Name</span>
          <span className="text-right">Pages</span>
          <span className="text-right">Chunks</span>
          <span className="text-right">Size</span>
          <span className="pl-6">Added</span>
          <span>Status</span>
          <span />
        </div>
        {shown.length === 0 && <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">No documents match.</div>}
        {shown.map((d) => (
          <div key={d.id} className="group grid grid-cols-[1fr_90px_90px_80px_120px_150px_88px] items-center border-b px-5 py-3 last:border-b-0 hover:bg-accent/40">
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary">
                <FileText className="size-4 text-muted-foreground" />
              </div>
              <span className="truncate text-[13px]">{d.name}</span>
            </div>
            <span className="text-right font-mono text-[12.5px] tabular-nums">{d.pages}</span>
            <span className="text-right font-mono text-[12.5px] tabular-nums">{d.chunks || "—"}</span>
            <span className="text-right font-mono text-[12.5px] text-muted-foreground tabular-nums">{d.sizeMb} MB</span>
            <span className="pl-6 text-[12.5px] text-muted-foreground">{d.added}</span>
            <StatusCell doc={d} />
            <div className="flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
              {d.status === "indexed" && (
                <button onClick={() => onAsk(d.id)} title="Ask about this document" aria-label="Ask about this document" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
                  <MessageSquareText className="size-4" />
                </button>
              )}
              <button onClick={() => remove(d.id)} title="Delete" aria-label="Delete" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-bad/15 hover:text-bad">
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>
        ))}
      </Panel>
    </div>
  );
}

function StatusCell({ doc }: { doc: Doc }) {
  if (doc.status === "indexed")
    return (
      <span className="flex items-center gap-1.5 text-[12.5px] text-good">
        <CircleCheck className="size-3.5" /> Ready
      </span>
    );
  if (doc.status === "failed")
    return (
      <span className="flex items-center gap-1.5 text-[12.5px] text-bad" title={doc.error}>
        <TriangleAlert className="size-3.5" /> Failed
      </span>
    );
  return (
    <div className="pr-4">
      <div className="flex items-center gap-1.5 text-[12.5px] text-warn">
        <LoaderCircle className="size-3.5 animate-spin" /> Indexing {doc.progress}%
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-warn transition-all" style={{ width: `${doc.progress}%` }} />
      </div>
    </div>
  );
}
