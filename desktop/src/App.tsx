import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { Sidebar } from "@/components/app/Sidebar";
import type { Page } from "@/components/app/common";
import { Home } from "@/screens/Home";
import { Workspace } from "@/screens/Workspace";
import { Library } from "@/screens/Library";
import { Models } from "@/screens/Models";
import { Performance } from "@/screens/Performance";
import { Settings } from "@/screens/Settings";

const SHORTCUTS: Record<string, Page> = { "1": "home", "2": "workspace", "3": "library", "4": "models", "5": "performance", ",": "settings" };

function Shell() {
  const { resolved } = useTheme();
  const [page, setPage] = useState<Page>("home");
  const [chatId, setChatId] = useState<string | null>("c1");
  const [docId, setDocId] = useState("d1");
  const [pending, setPending] = useState<string | null>(null);

  const newChat = () => {
    setChatId(null);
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
      <Sidebar
        page={page}
        chatId={chatId}
        onNavigate={setPage}
        onNewChat={newChat}
        onOpenChat={(id) => {
          setChatId(id);
          setPage("workspace");
        }}
      />
      <main className="relative min-w-0 flex-1 overflow-hidden">
        {page === "workspace" ? (
          <Workspace
            chatId={chatId}
            docId={docId}
            onDocChange={setDocId}
            pendingQuestion={pending}
            onPendingConsumed={() => setPending(null)}
            onNewChat={newChat}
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
                  setPending(q);
                  setPage("workspace");
                }}
                onOpenChat={(id) => {
                  setChatId(id);
                  setPage("workspace");
                }}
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
      <Toaster theme={resolved} position="bottom-right" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <Shell />
      </TooltipProvider>
    </ThemeProvider>
  );
}
