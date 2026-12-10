import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { api, useBackend, type BackendStatus } from "@/lib/backend";
import type { ChatSummary, Doc, Model, Storage } from "@/lib/types";
import { isSupported } from "@/lib/format";

/**
 * Everything the screens show, loaded from the local backend and shared.
 * Documents are re-read every second while one is indexing, models every
 * half second while one is downloading; otherwise only after a change.
 */
type Data = {
  backend: BackendStatus;
  loaded: boolean;
  docs: Doc[];
  chats: ChatSummary[];
  models: Model[];
  storage: Storage | null;
  activeModel: Model | undefined;
  /** search model + active language model installed */
  aiReady: boolean;
  reloadDocs: () => Promise<void>;
  reloadChats: () => Promise<void>;
  reloadModels: () => Promise<void>;
  importFiles: (files: FileList | File[]) => Promise<Doc[]>;
  deleteDoc: (id: string) => Promise<void>;
  deleteChat: (id: string) => Promise<void>;
  setActiveModel: (id: string) => Promise<void>;
  downloadModel: (id: string) => Promise<void>;
  cancelDownload: (id: string) => Promise<void>;
  deleteModel: (id: string) => Promise<void>;
};

const Ctx = createContext<Data | null>(null);

export function useData(): Data {
  const d = useContext(Ctx);
  if (!d) throw new Error("useData outside DataProvider");
  return d;
}

/** Show the error as a toast and keep going. */
function report(e: unknown, title = "Something went wrong") {
  toast.error(title, { description: e instanceof Error ? e.message : String(e) });
}

export function DataProvider({ children }: { children: ReactNode }) {
  const backend = useBackend();
  const ready = backend.status === "ready";
  const [loaded, setLoaded] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [storage, setStorage] = useState<Storage | null>(null);
  const finishedDownloads = useRef(new Set<string>());

  const reloadDocs = useCallback(async () => setDocs(await api<Doc[]>("/documents")), []);
  const reloadChats = useCallback(async () => setChats(await api<ChatSummary[]>("/chats")), []);
  const reloadStorage = useCallback(async () => setStorage(await api<Storage>("/storage")), []);
  const reloadModels = useCallback(async () => setModels(await api<Model[]>("/models")), []);

  // First load once the engine is ready.
  useEffect(() => {
    if (!ready) return;
    Promise.all([reloadDocs(), reloadChats(), reloadModels(), reloadStorage()])
      .then(() => setLoaded(true))
      .catch((e) => report(e, "Could not load your data"));
  }, [ready, reloadDocs, reloadChats, reloadModels, reloadStorage]);

  // Live progress: indexing.
  const indexing = docs.some((d) => d.status === "indexing");
  useEffect(() => {
    if (!indexing) return;
    const t = window.setInterval(() => reloadDocs().catch(() => {}), 1000);
    return () => window.clearInterval(t);
  }, [indexing, reloadDocs]);

  // Live progress: downloads. Tell the user when one finishes or fails.
  const downloading = models.some((m) => m.download);
  useEffect(() => {
    if (!downloading) return;
    const t = window.setInterval(() => reloadModels().catch(() => {}), 500);
    return () => window.clearInterval(t);
  }, [downloading, reloadModels]);
  const prevModels = useRef<Model[]>([]);
  useEffect(() => {
    for (const m of models) {
      const before = prevModels.current.find((p) => p.id === m.id);
      if (before?.download && !m.download) {
        if (m.installed && !finishedDownloads.current.has(m.id)) {
          toast.success(`${m.quant} downloaded`, { description: "Available offline from now on." });
          reloadStorage().catch(() => {});
        } else if (m.download_error) toast.error(`${m.quant} download failed`, { description: m.download_error });
      }
    }
    prevModels.current = models;
  }, [models, reloadStorage]);

  // Index finished or failed: tell the user.
  const prevDocs = useRef<Doc[]>([]);
  useEffect(() => {
    for (const d of docs) {
      const before = prevDocs.current.find((p) => p.id === d.id);
      if (before?.status === "indexing" && d.status === "indexed") toast.success(`${d.name} is ready`, { description: `${d.pages} pages · ${d.chunks} passages` });
      if (before?.status === "indexing" && d.status === "failed") toast.error(`Could not index ${d.name}`, { description: d.error ?? "" });
    }
    if (prevDocs.current.length && docs.some((d, i) => d.status !== prevDocs.current[i]?.status)) reloadStorage().catch(() => {});
    prevDocs.current = docs;
  }, [docs, reloadStorage]);

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      const pdfs = list.filter((f) => isSupported(f.name));
      if (list.some((f) => /\.doc$/i.test(f.name))) toast.error("Old Word files (.doc) are not supported", { description: "In Word, use File › Save As › .docx" });
      if (list.some((f) => /\.ppt$/i.test(f.name))) toast.error("Old PowerPoint files (.ppt) are not supported", { description: "In PowerPoint, use File › Save As › .pptx" });
      if (!pdfs.length) {
        if (!list.some((f) => /\.(doc|ppt)$/i.test(f.name))) toast.error("Only PDF, Word (.docx), PowerPoint (.pptx) and text (.txt, .md) files can be imported");
        return [];
      }
      const added: Doc[] = [];
      for (const f of pdfs) {
        const form = new FormData();
        form.append("file", f, f.name);
        try {
          added.push(await api<Doc>("/documents", { method: "POST", body: form }));
        } catch (e) {
          report(e, `Could not import ${f.name}`);
        }
      }
      if (added.length) toast(`${added.length} document${added.length > 1 ? "s" : ""} added`, { description: "Indexing on this computer…" });
      await reloadDocs();
      return added;
    },
    [reloadDocs],
  );

  const deleteDoc = useCallback(
    async (id: string) => {
      const doc = docs.find((d) => d.id === id);
      try {
        const r = await api<{ deleted_chats: number }>(`/documents/${id}`, { method: "DELETE" });
        const chatsText = r.deleted_chats ? ` and its ${r.deleted_chats} chat${r.deleted_chats > 1 ? "s" : ""}` : "";
        toast(`Removed ${doc?.name ?? "document"}`, { description: `The file, its index${chatsText} were deleted from this computer.` });
        await Promise.all([reloadDocs(), reloadChats(), reloadStorage()]);
      } catch (e) {
        report(e, "Could not delete");
      }
    },
    [docs, reloadDocs, reloadChats, reloadStorage],
  );

  const deleteChat = useCallback(
    async (id: string) => {
      try {
        await api(`/chats/${id}`, { method: "DELETE" });
        await reloadChats();
      } catch (e) {
        report(e, "Could not delete the chat");
      }
    },
    [reloadChats],
  );

  const modelAction = useCallback(async (path: string, method: string, body?: object) => {
    try {
      setModels(
        await api<Model[]>(path, {
          method,
          body: body ? JSON.stringify(body) : undefined,
          headers: body ? { "Content-Type": "application/json" } : undefined,
        }),
      );
      return true;
    } catch (e) {
      report(e);
      return false;
    }
  }, []);

  const setActiveModel = useCallback(
    async (id: string) => {
      const m = models.find((x) => x.id === id);
      if (await modelAction("/models/active", "PUT", { id })) toast.success(`Now using ${m?.quant}`, { description: "It loads with the next question (about 1–2 s)." });
    },
    [models, modelAction],
  );
  const downloadModel = useCallback(async (id: string) => void (await modelAction(`/models/${id}/download`, "POST")), [modelAction]);
  const cancelDownload = useCallback(async (id: string) => {
    finishedDownloads.current.add(id); // no "downloaded" toast for a cancelled one
    await modelAction(`/models/${id}/download`, "DELETE");
    window.setTimeout(() => finishedDownloads.current.delete(id), 2000);
  }, [modelAction]);
  const deleteModel = useCallback(
    async (id: string) => {
      const m = models.find((x) => x.id === id);
      if (await modelAction(`/models/${id}`, "DELETE")) {
        toast(`${m?.quant} deleted`, { description: "Download it again any time." });
        reloadStorage().catch(() => {});
      }
    },
    [models, modelAction, reloadStorage],
  );

  const activeModel = models.find((m) => m.active);
  const aiReady = !!activeModel?.installed && !!models.find((m) => m.kind === "embedding")?.installed;

  const value = useMemo<Data>(
    () => ({ backend, loaded, docs, chats, models, storage, activeModel, aiReady, reloadDocs, reloadChats, reloadModels, importFiles, deleteDoc, deleteChat, setActiveModel, downloadModel, cancelDownload, deleteModel }),
    [backend, loaded, docs, chats, models, storage, activeModel, aiReady, reloadDocs, reloadChats, reloadModels, importFiles, deleteDoc, deleteChat, setActiveModel, downloadModel, cancelDownload, deleteModel],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
