import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { DataProvider, useData } from "@/lib/data";
import { Sidebar } from "@/components/app/Sidebar";
import { Welcome } from "@/components/app/Welcome";
import { usePrefs } from "@/lib/prefs";
import type { Page } from "@/components/app/common";
import { Home } from "@/screens/Home";
import { Workspace } from "@/screens/Workspace";
import { Library } from "@/screens/Library";
import { Models } from "@/screens/Models";
import { Performance } from "@/screens/Performance";
import { Settings } from "@/screens/Settings";

// Development only: open a screen from the address, e.g. ?page=performance or ?chat=<id>
// (used to take the website screenshots). Ignored in the installed app.
const devParams = import.meta.env.DEV ? new URLSearchParams(window.location.search) : null;

const SHORTCUTS: Record<string, Page> = { "1": "home", "2": "workspace", "3": "library", "4": "models", "5": "performance", ",": "settings" };

function Shell() {
  const { resolved } = useTheme();
  const { docs, chats } = useData();
  const { nameAsked } = usePrefs();
  const [page, setPage] = useState<Page>(() => (devParams?.get("page") as Page | null) ?? (devParams?.get("chat") ? "workspace" : "home"));
  const [chatId, setChatId] = useState<string | null>(() => devParams?.get("chat") ?? null);
  const [docId, setDocId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ id: number; text: string } | null>(null);

  // Always have a document selected when one is ready (the newest by default).
  useEffect(() => {
    const ready = docs.filter((d) => d.status === "indexed");
    if (!ready.some((d) => d.id === docId)) setDocId(ready[0]?.id ?? null);
  }, [docs, docId]);

  const newChat = () => {
    setChatId(null);
    setPage("workspace");
  };

  const openChat = (id: string) => {
    const c = chats.find((x) => x.id === id);
    if (c) setDocId(c.doc_id);
    setChatId(id);
    setPage("workspace");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (SHORTCUTS[e.key]) {
        e.preventDefault();
        setPage(SHORTCUTS[e.key]);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        newChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar page={page} chatId={chatId} onNavigate={setPage} onNewChat={newChat} onOpenChat={openChat} />
      <main className="relative min-w-0 flex-1 overflow-hidden">
        {page === "workspace" ? (
          <Workspace
            chatId={chatId}
            onChatCreated={setChatId}
            docId={docId}
            onDocChange={(id) => {
              setDocId(id);
              setChatId(null); // a chat is about one document
            }}
            pendingQuestion={pending}
            onPendingConsumed={() => setPending(null)}
            onNewChat={newChat}
            onNavigate={setPage}
          />
        ) : (
          <div className="thin-scroll h-full overflow-y-auto">
            {/* Drag strip so the window can be moved from any screen */}
            <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-10 h-8" />
            {page === "home" && (
              <Home
                docId={docId}
                onDocChange={setDocId}
                onAsk={(q) => {
                  setChatId(null);
                  setPending({ id: Date.now(), text: q });
                  setPage("workspace");
                }}
                onOpenChat={openChat}
                onNavigate={setPage}
              />
            )}
            {page === "library" && (
              <Library
                onAsk={(id) => {
                  setDocId(id);
                  newChat();
                }}
              />
            )}
            {page === "models" && <Models />}
            {page === "performance" && <Performance />}
            {page === "settings" && <Settings />}
          </div>
        )}
      </main>
      {!nameAsked && !devParams?.get("page") && <Welcome />}
      <Toaster theme={resolved} position="bottom-right" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <DataProvider>
          <Shell />
        </DataProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
