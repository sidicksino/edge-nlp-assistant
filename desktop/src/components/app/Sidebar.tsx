import { Activity, Boxes, FileText, House, MessageSquareText, Plus, Search, Settings, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { chats, models, user } from "@/data/sample";
import { useBackend } from "@/lib/backend";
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
  const active = models.find((m) => m.state === "active");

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
        <button className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-[13px] text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground">
          <Search className="size-4" />
          Search
          <kbd className="ml-auto font-mono text-[10px]">⌘K</kbd>
        </button>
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
        {chats.map((c) => (
          <button
            key={c.id}
            onClick={() => onOpenChat(c.id)}
            className={cn(
              "flex w-full flex-col rounded-lg px-3 py-1.5 text-left transition",
              page === "workspace" && chatId === c.id ? "bg-sidebar-accent text-foreground" : "hover:bg-sidebar-accent",
            )}
          >
            <span className="truncate text-[13px]">{c.title}</span>
            <span className="truncate text-[11px] text-muted-foreground">{c.updated}</span>
          </button>
        ))}
      </div>

      <div className="space-y-2 border-t border-sidebar-border p-3">
        <EngineCard model={`${active?.name.replace("-Instruct", "")} · ${active?.bits}`} />
        <div className="flex items-center gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
            <div className="brand-gradient grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold text-black/80">
              {user.name[0]}
            </div>
            <span className="truncate text-[13px] text-foreground">{user.name}</span>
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
function EngineCard({ model }: { model: string }) {
  const b = useBackend();
  const view = {
    starting: { tone: "warn", pulse: true, title: "Starting AI engine…", detail: "Takes a few seconds" },
    ready: { tone: "good", pulse: true, title: "Ready · works offline", detail: model },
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
