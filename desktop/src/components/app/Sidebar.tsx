import { useState } from "react";
import { Activity, Boxes, FileText, House, MessageSquareText, Plus, Search, Settings, UserRound, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/lib/prefs";
import { useData } from "@/lib/data";
import { timeAgo } from "@/lib/format";
import { BrandMark, StatusDot, type Page } from "./common";

const NAV: { page: Page; label: string; icon: LucideIcon; shortcut: string }[] = [
  { page: "home", label: "Home", icon: House, shortcut: "1" },
  { page: "workspace", label: "AI Workspace", icon: MessageSquareText, shortcut: "2" },
  { page: "library", label: "Documents", icon: FileText, shortcut: "3" },
  { page: "models", label: "Models", icon: Boxes, shortcut: "4" },
  { page: "performance", label: "Performance", icon: Activity, shortcut: "5" },
];

type Props = {
  page: Page;
  chatId: string | null;
  onNavigate: (page: Page) => void;
  onOpenChat: (id: string) => void;
  onNewChat: () => void;
};

export function Sidebar({ page, chatId, onNavigate, onOpenChat, onNewChat }: Props) {
  const { chats, deleteChat } = useData();
  const { name } = usePrefs();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const shown = chats.filter((c) => c.title.toLowerCase().includes(query.toLowerCase()) || (c.doc_name ?? "").toLowerCase().includes(query.toLowerCase()));

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* Space for the macOS window buttons; the strip also drags the window. */}
      <div data-tauri-drag-region className="h-11 shrink-0" />

      <div className="flex items-center gap-2.5 px-4 pb-4">
        <BrandMark />
        <div className="leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-foreground">SINO Edge</div>
          <div className="text-[11px] text-muted-foreground">Private · on-device AI</div>
        </div>
      </div>

      <div className="space-y-1 px-3">
        <button
          onClick={onNewChat}
          className="flex h-9 w-full items-center gap-2 rounded-lg border bg-surface px-3 text-[13px] font-medium text-foreground shadow-xs transition hover:bg-accent"
        >
          <Plus className="size-4" />
          New chat
          <kbd className="ml-auto font-mono text-[10px] text-muted-foreground">⌘N</kbd>
        </button>
        {searching ? (
          <div className="flex h-9 items-center gap-2 rounded-lg border bg-surface px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setSearching(false), setQuery(""))}
              placeholder="Search chats"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            <button onClick={() => (setSearching(false), setQuery(""))} aria-label="Close search" className="text-muted-foreground hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <button onClick={() => setSearching(true)} className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-[13px] text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground">
            <Search className="size-4" />
            Search chats
          </button>
        )}
      </div>

      <nav className="mt-3 space-y-0.5 px-3">
        {NAV.map(({ page: p, label, icon: Icon, shortcut }) => (
          <button
            key={p}
            onClick={() => onNavigate(p)}
            className={cn(
              "group flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[13px] transition",
              page === p
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-foreground",
            )}
          >
            <Icon className={cn("size-4", page === p ? "text-brand" : "text-muted-foreground group-hover:text-foreground")} />
            {label}
            <kbd className="ml-auto font-mono text-[10px] text-muted-foreground opacity-0 transition group-hover:opacity-100">⌘{shortcut}</kbd>
          </button>
        ))}
      </nav>

      <div className="mt-6 flex items-center justify-between px-6 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        Recent chats
      </div>
      <div className="thin-scroll mt-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {shown.length === 0 && (
          <div className="px-3 py-2 text-[12px] text-muted-foreground">{query ? "No chat matches." : "Your questions will appear here."}</div>
        )}
        {shown.map((c) => (
          <div
            key={c.id}
            className={cn(
              "group relative flex w-full rounded-lg transition",
              page === "workspace" && chatId === c.id ? "bg-sidebar-accent text-foreground" : "hover:bg-sidebar-accent",
            )}
          >
            <button onClick={() => onOpenChat(c.id)} className="flex min-w-0 flex-1 flex-col px-3 py-1.5 text-left">
              <span className="truncate pr-5 text-[13px]">{c.title}</span>
              <span className="truncate text-[11px] text-muted-foreground">
                {timeAgo(c.updated)} · {c.doc_name ?? "deleted document"}
              </span>
            </button>
            <button
              onClick={() => deleteChat(c.id)}
              title="Delete chat"
              aria-label="Delete chat"
              className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-bad/15 hover:text-bad"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-sidebar-border p-3">
        <EngineCard />
        <div className="flex items-center gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
            <div className="brand-gradient grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold text-black/80">
              {name ? name[0].toUpperCase() : <UserRound className="size-3.5" />}
            </div>
            <span className="truncate text-[13px] text-foreground">{name || "You"}</span>
          </div>
          <button
            onClick={() => onNavigate("settings")}
            title="Settings" aria-label="Settings"
            className={cn(
              "grid size-8 place-items-center rounded-lg transition hover:bg-sidebar-accent",
              page === "settings" ? "bg-sidebar-accent text-foreground" : "text-muted-foreground",
            )}
          >
            <Settings className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Live status of the local AI engine (started by the app, Phase 5). */
function EngineCard() {
  const { backend: b, loaded, aiReady, activeModel } = useData();
  const model = activeModel ? `${activeModel.name.replace("-Instruct", "")} · ${activeModel.bits}` : "";
  const view = {
    starting: { tone: "warn", pulse: true, title: "Starting AI engine…", detail: "Takes a few seconds" },
    ready: !loaded
      ? { tone: "warn", pulse: true, title: "Starting AI engine…", detail: "Loading your data" }
      : aiReady
        ? { tone: "good", pulse: true, title: "Ready · works offline", detail: model }
        : { tone: "warn", pulse: false, title: "AI model needed", detail: "Download it in Models" },
    error: { tone: "bad", pulse: false, title: "AI engine problem", detail: b.status === "error" ? b.message : "" },
    preview: { tone: "idle", pulse: false, title: "Preview · no AI engine", detail: "Run the app to use the AI" },
  }[b.status] as { tone: "good" | "warn" | "bad" | "idle"; pulse: boolean; title: string; detail: string };

  return (
    <div className="rounded-xl border bg-surface/60 p-3" title={view.detail}>
      <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
        <StatusDot tone={view.tone} pulse={view.pulse} />
        {view.title}
      </div>
      <div className={cn("mt-1 truncate text-[11px]", b.status === "error" ? "text-bad" : "text-muted-foreground")}>{view.detail}</div>
    </div>
  );
}
