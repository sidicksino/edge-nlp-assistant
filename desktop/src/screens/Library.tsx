import { useRef, useState, type DragEvent } from "react";
import { CircleCheck, FileText, LoaderCircle, MessageSquareText, Search, Trash2, TriangleAlert, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { useData } from "@/lib/data";
import { ACCEPT, formatBytes, timeAgo, unitCount } from "@/lib/format";
import type { Doc } from "@/lib/types";
import { PageHeader, Panel } from "@/components/app/common";

type Filter = "all" | "indexed" | "indexing" | "failed";

export function Library({ onAsk }: { onAsk: (docId: string) => void }) {
  const { docs, loaded, importFiles, deleteDoc } = useData();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dragging, setDragging] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    importFiles(e.dataTransfer.files);
  }

  const shown = docs.filter((d) => (filter === "all" || d.status === filter) && d.name.toLowerCase().includes(query.toLowerCase()));
  const counts = {
    all: docs.length,
    indexed: docs.filter((d) => d.status === "indexed").length,
    indexing: docs.filter((d) => d.status === "indexing").length,
    failed: docs.filter((d) => d.status === "failed").length,
  };

  return (
    <div className="mx-auto max-w-[1080px] px-10 py-10">
      <PageHeader
        title="Documents"
        subtitle="PDF, Word, PowerPoint and text files are read, split into passages and indexed on this computer. Nothing is uploaded."
        actions={
          <button onClick={() => input.current?.click()} className="flex h-9 items-center gap-2 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background transition hover:opacity-90">
            <Upload className="size-4" /> Import
          </button>
        }
      />
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) importFiles(e.target.files);
          e.target.value = "";
        }}
      />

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
        <div className="mt-3 text-[14px] font-medium">Drop files here, or click to choose</div>
        <div className="mt-1 text-[12px] text-muted-foreground">PDF · Word (.docx) · PowerPoint (.pptx) · text (.txt, .md) · scanned pages and images need OCR (not supported yet)</div>
      </div>

      <div className="mt-8 flex items-center gap-3">
        <div className="flex rounded-lg border bg-surface/60 p-0.5">
          {(["all", "indexed", "indexing", "failed"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn("h-7 rounded-md px-3 text-[12.5px] capitalize transition", filter === f ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {f === "all" ? "All" : f === "indexed" ? "Ready" : f} <span className="ml-1 font-mono text-[11px] text-muted-foreground">{counts[f]}</span>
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
        <div className="grid grid-cols-[1fr_80px_90px_90px_110px_150px_88px] items-center border-b px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground">
          <span>Name</span>
          <span className="text-right">Length</span>
          <span className="text-right">Passages</span>
          <span className="text-right">Size</span>
          <span className="pl-6">Added</span>
          <span>Status</span>
          <span />
        </div>
        {loaded && shown.length === 0 && (
          <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">{docs.length ? "No documents match." : "No documents yet. Import a PDF, Word, PowerPoint or text file to start."}</div>
        )}
        {shown.map((d) => (
          <div key={d.id} className="group grid grid-cols-[1fr_80px_90px_90px_110px_150px_88px] items-center border-b px-5 py-3 last:border-b-0 hover:bg-accent/40">
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary">
                <FileText className="size-4 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13px]">{d.name}</div>
                {d.status === "failed" && d.error && <div className="truncate text-[11.5px] text-bad">{d.error}</div>}
              </div>
            </div>
            <span className="text-right font-mono text-[12.5px] tabular-nums">{d.pages ? unitCount(d.name, d.pages) : "—"}</span>
            <span className="text-right font-mono text-[12.5px] tabular-nums">{d.chunks || "—"}</span>
            <span className="text-right font-mono text-[12.5px] text-muted-foreground tabular-nums">{formatBytes(d.size_bytes)}</span>
            <span className="pl-6 text-[12.5px] text-muted-foreground">{timeAgo(d.added)}</span>
            <StatusCell doc={d} />
            <div className={cn("flex justify-end gap-1 transition", confirming === d.id ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
              {confirming === d.id ? (
                <>
                  <button onClick={() => setConfirming(null)} className="h-8 rounded-lg px-2 text-[12px] text-muted-foreground hover:bg-accent">
                    Keep
                  </button>
                  <button
                    onClick={() => {
                      setConfirming(null);
                      deleteDoc(d.id);
                    }}
                    className="h-8 rounded-lg bg-bad/15 px-2 text-[12px] font-medium text-bad hover:bg-bad/25"
                  >
                    Delete
                  </button>
                </>
              ) : (
                <>
                  {d.status === "indexed" && (
                    <button onClick={() => onAsk(d.id)} title="Ask about this document" aria-label="Ask about this document" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
                      <MessageSquareText className="size-4" />
                    </button>
                  )}
                  <button onClick={() => setConfirming(d.id)} title="Delete" aria-label="Delete" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-bad/15 hover:text-bad">
                    <Trash2 className="size-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </Panel>
      <p className="mt-3 text-[11.5px] text-muted-foreground">Deleting a document also deletes its chats. Your original file is never changed.</p>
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
      <span className="flex items-center gap-1.5 text-[12.5px] text-bad" title={doc.error ?? ""}>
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
