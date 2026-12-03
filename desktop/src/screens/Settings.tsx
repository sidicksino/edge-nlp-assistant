import { useState, type ReactNode } from "react";
import { FolderOpen, Monitor, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Panel, SampleBadge, StatusDot } from "@/components/app/common";

export function Settings() {
  const { choice, setChoice } = useTheme();
  const [model, setModel] = useState("Q4_K_M");
  const [chunks, setChunks] = useState(3);
  const [offline, setOffline] = useState(true);
  const [sources, setSources] = useState(true);
  const [launch, setLaunch] = useState(false);

  return (
    <div className="mx-auto max-w-[820px] px-10 py-10">
      <PageHeader title="Settings" subtitle="Everything stays on this computer." actions={<SampleBadge />} />

      <Section title="Appearance">
        <Row label="Theme" hint="Dark is the default">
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
          <Segmented value={model} onChange={setModel} options={[{ value: "Q4_K_M", label: "4-bit · fastest" }, { value: "Q8_0", label: "8-bit" }]} />
        </Row>
        <Row label="Passages per answer" hint="More passages = more context, slower first word">
          <Segmented value={chunks} onChange={setChunks} options={[3, 4, 5].map((n) => ({ value: n, label: String(n) }))} />
        </Row>
        <Row label="Search method" hint="Meaning (MiniLM) + exact words (BM25) — 100% on our test set">
          <span className="font-mono text-[12.5px] text-muted-foreground">Hybrid</span>
        </Row>
        <Row label="Creativity (temperature)" hint="Low keeps answers close to the document">
          <span className="font-mono text-[12.5px] text-muted-foreground">0.1</span>
        </Row>
        <Row label="Show sources under answers">
          <Switch checked={sources} onCheckedChange={setSources} />
        </Row>
      </Section>

      <Section title="Privacy and offline">
        <Row label="Offline mode" hint="Block every internet connection. Model downloads and updates are paused.">
          <Switch checked={offline} onCheckedChange={setOffline} />
        </Row>
        <Row label="Data sent to the internet" hint="Documents, questions and answers never leave this computer">
          <span className="text-[12.5px] font-medium text-good">None</span>
        </Row>
      </Section>

      <Section title="Storage">
        <PathRow label="Documents and index" path="~/Library/Application Support/SINO Edge/documents" />
        <PathRow label="Models" path="~/Library/Application Support/SINO Edge/models" />
      </Section>

      <Section title="App">
        <Row label="Open at login">
          <Switch checked={launch} onCheckedChange={setLaunch} />
        </Row>
        <Row label="AI engine" hint="Runs in the background, only reachable from this computer">
          <span className="flex items-center gap-2 text-[12.5px]">
            <StatusDot tone="idle" /> Not connected yet (Phase 5)
          </span>
        </Row>
        <Row label="Version">
          <span className="font-mono text-[12.5px] text-muted-foreground">0.1.0 · preview</span>
        </Row>
      </Section>
    </div>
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
    <Row label={label} hint={path}>
      <button onClick={() => toast("Folder picker arrives with the backend (Phase 7)")} className="flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] transition hover:bg-accent">
        <FolderOpen className="size-3.5" /> Change
      </button>
    </Row>
  );
}

function Segmented<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: ReactNode }[] }) {
  return (
    <div className="flex rounded-lg border bg-secondary/50 p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] transition",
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
