import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Page = "home" | "workspace" | "library" | "models" | "performance" | "settings";

/** SINO Edge mark: an "edge node" — a rounded hexagon holding a spark. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <defs>
        <linearGradient id="sino-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.85 0.13 80)" />
          <stop offset="0.5" stopColor="oklch(0.78 0.12 200)" />
          <stop offset="1" stopColor="oklch(0.62 0.21 285)" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5 27.7 9.25v13.5L16 29.5 4.3 22.75V9.25Z"
        fill="url(#sino-g)"
        stroke="oklch(1 0 0 / 0.25)"
        strokeWidth="0.75"
      />
      <path d="M16 9.5c.6 3.6 2.9 5.9 6.5 6.5-3.6.6-5.9 2.9-6.5 6.5-.6-3.6-2.9-5.9-6.5-6.5 3.6-.6 5.9-2.9 6.5-6.5Z" fill="oklch(0.16 0.01 270)" />
    </svg>
  );
}

/** Small status dot with an optional soft pulse. */
export function StatusDot({ tone = "good", pulse = false }: { tone?: "good" | "warn" | "bad" | "idle"; pulse?: boolean }) {
  const color = { good: "bg-good", warn: "bg-warn", bad: "bg-bad", idle: "bg-muted-foreground" }[tone];
  return (
    <span className="relative inline-flex size-2">
      {pulse && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", color)} />}
      <span className={cn("relative inline-flex size-2 rounded-full", color)} />
    </span>
  );
}

/** Rounded surface used for every panel. */
export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl border bg-surface/80 shadow-[0_1px_0_0_oklch(1_0_0/0.03)_inset]", className)}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-[13px] font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

/** Page header with a serif title, used by every screen except Home. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-6 pb-6">
      <div>
        <h1 className="font-serif text-[34px] leading-tight tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A tile with a label, a big number and an optional hint. */
export function Stat({ label, value, unit, hint, icon }: { label: string; value: string; unit?: string; hint?: string; icon?: ReactNode }) {
  return (
    <Panel className="p-4">
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="font-mono text-[26px] leading-none font-medium tracking-tight tabular-nums">{value}</span>
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </div>
      {hint && <div className="mt-2 text-[12px] text-muted-foreground">{hint}</div>}
    </Panel>
  );
}

/** Marks screens that still show sample data (removed in Phases 6–7). */
export function SampleBadge() {
  return (
    <span className="rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground" title="This screen shows sample data until the local backend is connected">
      Sample data
    </span>
  );
}

/** Very small markdown: **bold** only (answers from the model). */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}
