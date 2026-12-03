import { useEffect, useState, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { useData } from "@/lib/data";
import { api } from "@/lib/backend";
import type { Stats, UpdateInfo } from "@/lib/types";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "@/components/ui/button";
import { cleanName, setPrefs, usePrefs } from "@/lib/prefs";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Panel, StatusDot } from "@/components/app/common";

export function Settings() {
  const { choice, setChoice } = useTheme();
  const { models, activeModel, setActiveModel, storage, backend, aiReady } = useData();
  const prefs = usePrefs();
  const llms = models.filter((m) => m.kind === "llm");
  const ready = backend.status === "ready";
  const [preload, setPreload] = useState<boolean | null>(null);
  const [internet, setInternet] = useState<Stats["internet"]>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [update, setUpdate] = useState<{ state: "idle" | "checking" | "error"; info?: UpdateInfo; message?: string }>({ state: "idle" });

  const checkUpdate = async () => {
    setUpdate({ state: "checking" });
    try {
      setUpdate({ state: "idle", info: await api<UpdateInfo>("/update") });
    } catch (e) {
      setUpdate({ state: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };
  const openSite = (url: string) => openUrl(url).catch(() => window.open(url, "_blank"));

  useEffect(() => {
    if (!ready) return;
    api<{ preload: boolean }>("/settings").then((s) => setPreload(s.preload)).catch(() => {});
    api<{ version: string }>("/health").then((h) => setVersion(h.version)).catch(() => {});
    const read = () => api<Stats>("/stats").then((s) => setInternet(s.internet)).catch(() => {});
    read();
    const id = window.setInterval(read, 3000);
    return () => window.clearInterval(id);
  }, [ready]);

  const changePreload = (v: boolean) => {
    setPreload(v);
    api("/settings", { method: "PUT", body: JSON.stringify({ preload: v }), headers: { "Content-Type": "application/json" } }).catch(() => setPreload(!v));
  };
  const engine =
    backend.status === "ready"
      ? aiReady
        ? { tone: "good" as const, text: "Running on 127.0.0.1 · works offline" }
        : { tone: "warn" as const, text: "Running · AI model needed" }
      : backend.status === "error"
        ? { tone: "bad" as const, text: backend.message }
        : backend.status === "starting"
          ? { tone: "warn" as const, text: "Starting…" }
          : { tone: "idle" as const, text: "Not running (browser preview)" };

  return (
    <div className="mx-auto max-w-[820px] px-10 py-10">
      <PageHeader title="Settings" subtitle="Everything stays on this computer." />

      <Section title="Profile">
        <Row label="Your name" hint="Used in the greeting on Home. Leave empty for no name.">
          <NameInput value={prefs.name} />
        </Row>
      </Section>

      <Section title="Appearance">
        <Row label="Theme" hint="Light is the default">
          <Segmented<ThemeChoice>
            value={choice}
            onChange={setChoice}
            options={[
              { value: "dark", label: "Dark", icon: <Moon className="size-3.5" /> },
              { value: "light", label: "Light", icon: <Sun className="size-3.5" /> },
              { value: "system", label: "System", icon: <Monitor className="size-3.5" /> },
            ]}
          />
        </Row>
      </Section>

      <Section title="AI model">
        <Row label="Language model" hint="Used for every answer">
          <Segmented
            value={activeModel?.id ?? "q4"}
            onChange={(id) => id !== activeModel?.id && setActiveModel(id)}
            options={llms.map((m) => ({ value: m.id, label: m.id === "q4" ? "4-bit · fastest" : "8-bit", disabled: !m.installed, title: m.installed ? undefined : "Download it in Models first" }))}
          />
        </Row>
        <Row label="Passages per answer" hint="3 = our tested setting. More passages = more context, slower first word">
          <Segmented value={prefs.passages} onChange={(n) => setPrefs({ passages: n })} options={[3, 4, 5].map((n) => ({ value: n, label: String(n) }))} />
        </Row>
        <Row label="Search method" hint="Meaning (MiniLM) + exact words (BM25) — 100% on our test set">
          <span className="font-mono text-[12.5px] text-muted-foreground">Hybrid</span>
        </Row>
        <Row label="Load the model at start" hint="Faster first answer. Uses about 1.4 GB of memory while the app is open">
          <Switch checked={preload ?? true} disabled={preload === null} onCheckedChange={changePreload} />
        </Row>
        <Row label="Creativity (temperature)" hint="Low keeps answers close to the document">
          <span className="font-mono text-[12.5px] text-muted-foreground">0.1</span>
        </Row>
      </Section>

      <Section title="Privacy and offline">
        <Row label="Offline mode" hint="Pause model downloads. Questions and documents never need the internet anyway.">
          <Switch checked={prefs.offline} onCheckedChange={(v) => setPrefs({ offline: v })} />
        </Row>
        <Row label="Data sent to the internet" hint="Documents, questions and answers never leave this computer">
          {internet == null ? (
            <span className="text-[12.5px] text-muted-foreground">—</span>
          ) : internet.attempts === 0 ? (
            <span className="text-[12.5px] font-medium text-good">None · 0 connections</span>
          ) : (
            <span className="text-[12.5px] font-medium" title={internet.last.join("\n")}>
              {internet.attempts} connection{internet.attempts > 1 ? "s" : ""} (model downloads)
            </span>
          )}
        </Row>
      </Section>

      <Section title="Storage">
        <PathRow label="Documents, index and chats" path={storage?.data_dir ?? "—"} />
        <PathRow label="Models" path={storage?.models_dir ?? "—"} />
      </Section>

      <Section title="App">
        <Row label="AI engine" hint="Runs in the background, only reachable from this computer">
          <span className="flex items-center gap-2 text-[12.5px]">
            <StatusDot tone={engine.tone} /> {engine.text}
          </span>
        </Row>
        <Row label="Version" hint="Checking asks GitHub for the newest version number. Nothing about you or your documents is sent.">
          <span className="flex items-center gap-3">
            <span className="font-mono text-[12.5px] text-muted-foreground">{version ?? "—"}</span>
            {update.info?.available ? (
              <Button size="sm" onClick={() => openSite(update.info!.url)}>
                Get version {update.info.latest}
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled={!ready || update.state === "checking"} onClick={checkUpdate}>
                {update.state === "checking" ? "Checking…" : update.info ? "Up to date ✓" : "Check for updates"}
              </Button>
            )}
          </span>
        </Row>
        {update.state === "error" && <p className="-mt-1 px-1 pb-2 text-right text-[12px] text-muted-foreground">{update.message}</p>}
      </Section>
    </div>
  );
}

/** Saved when the field loses focus or Enter is pressed. */
function NameInput({ value }: { value: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const save = () => {
    const name = cleanName(draft);
    setDraft(name);
    if (name !== value) setPrefs({ name, nameAsked: true });
  };
  return (
    <input
      aria-label="Your name"
      value={draft}
      maxLength={60}
      placeholder="Your first name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      className="h-9 w-56 rounded-lg border bg-background px-3 text-[13px] outline-none transition placeholder:text-muted-foreground focus:border-brand focus:ring-3 focus:ring-brand/20"
    />
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="mb-2.5 px-1 text-[13px] font-medium text-muted-foreground">{title}</h2>
      <Panel className="divide-y">{children}</Panel>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center gap-6 px-5 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px]">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function PathRow({ label, path }: { label: string; path: string }) {
  return (
    <div className="px-5 py-3">
      <div className="text-[13.5px]">{label}</div>
      <div className="mt-0.5 font-mono text-[11.5px] break-all text-muted-foreground select-text">{path}</div>
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: ReactNode; disabled?: boolean; title?: string }[];
}) {
  return (
    <div className="flex rounded-lg border bg-secondary/50 p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          disabled={o.disabled}
          title={o.title}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] transition disabled:opacity-40",
            value === o.value ? "bg-surface font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
