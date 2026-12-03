import { useEffect, useRef, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Cpu, Gauge, MemoryStick, Search, Timer, Zap } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { api } from "@/lib/backend";
import { useData } from "@/lib/data";
import { clockTime } from "@/lib/format";
import type { Metrics, Stats } from "@/lib/types";
import { PageHeader, Panel, SectionTitle, Stat } from "@/components/app/common";

type Point = { t: number; ram: number; cpu: number };
type Answer = Metrics & { created: number; question: string };
const WINDOW = 60; // seconds shown

const ramConfig = { ram: { label: "Memory (GB)", color: "var(--chart-1)" } } satisfies ChartConfig;
const cpuConfig = { cpu: { label: "CPU (%)", color: "var(--chart-2)" } } satisfies ChartConfig;

export function Performance() {
  const { backend, chats } = useData();
  const ready = backend.status === "ready";
  const [points, setPoints] = useState<Point[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const tick = useRef(0);

  // Live readings from the AI engine, once per second, while this screen is open.
  useEffect(() => {
    if (!ready) return;
    const read = () =>
      api<Stats>("/stats")
        .then((s) => {
          setStats(s);
          setPoints((p) => [...p.slice(-(WINDOW - 1)), { t: tick.current++, ram: +(s.memory_mb / 1000).toFixed(3), cpu: s.cpu_percent }]);
        })
        .catch(() => {});
    read();
    const id = window.setInterval(read, 1000);
    return () => window.clearInterval(id);
  }, [ready]);

  // Timings of the last answers (refreshed when a chat changes).
  useEffect(() => {
    if (ready) api<Answer[]>("/answers?limit=10").then(setAnswers).catch(() => {});
  }, [ready, chats]);

  const avg = (k: "first_token_s" | "tokens_per_s" | "search_ms") => (answers.length ? answers.reduce((s, a) => s + a[k], 0) / answers.length : null);
  const firstWord = avg("first_token_s");
  const writing = avg("tokens_per_s");
  const search = avg("search_ms");
  const maxRam = Math.max(2, ...points.map((p) => p.ram));

  return (
    <div className="mx-auto max-w-[1080px] px-10 py-10">
      <PageHeader title="Performance" subtitle="How the local AI behaves on this computer, live. Measured by the AI engine itself." />

      <div className="grid grid-cols-6 gap-3">
        <Stat icon={<MemoryStick className="size-3.5" />} label="Memory" value={stats ? (stats.memory_mb / 1000).toFixed(2) : "—"} unit="GB" hint={stats?.model_loaded ? "Engine + model" : "Model not loaded"} />
        <Stat icon={<Cpu className="size-3.5" />} label="CPU" value={stats ? String(Math.round(stats.cpu_percent)) : "—"} unit="%" hint={stats ? `${stats.threads} of ${stats.cpu_cores} cores` : ""} />
        <Stat icon={<Gauge className="size-3.5" />} label="Model load" value={stats?.model_load_s != null ? stats.model_load_s.toFixed(2) : "—"} unit="s" hint={stats ? `${stats.active_model === "q8" ? "Q8_0" : "Q4_K_M"} · in background` : ""} />
        <Stat icon={<Timer className="size-3.5" />} label="First word" value={firstWord != null ? firstWord.toFixed(2) : "—"} unit="s" hint={answers.length ? `Last ${answers.length} answers` : "No answers yet"} />
        <Stat icon={<Zap className="size-3.5" />} label="Writing" value={writing != null ? writing.toFixed(1) : "—"} unit="tok/s" hint="Average" />
        <Stat icon={<Search className="size-3.5" />} label="Search" value={search != null ? search.toFixed(0) : "—"} unit="ms" hint="MiniLM + BM25" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <LiveChart title="Memory" unit="GB" config={ramConfig} dataKey="ram" points={points} domain={[0, Math.ceil(maxRam * 2) / 2]} />
        <LiveChart title="CPU" unit="% of all cores" config={cpuConfig} dataKey="cpu" points={points} domain={[0, 100]} />
      </div>

      <div className="mt-8">
        <SectionTitle>Recent answers</SectionTitle>
        <Panel className="overflow-hidden">
          <div className="grid grid-cols-[70px_1fr_90px_100px_100px_90px_80px] border-b px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground">
            <span>Time</span>
            <span>Question</span>
            <span>Model</span>
            <span className="text-right">First word</span>
            <span className="text-right">Writing</span>
            <span className="text-right">Search</span>
            <span className="text-right">Total</span>
          </div>
          {answers.length === 0 && <div className="px-5 py-8 text-center text-[13px] text-muted-foreground">Ask a question and its timings appear here.</div>}
          {answers.map((a) => (
            <div key={a.created} className="grid grid-cols-[70px_1fr_90px_100px_100px_90px_80px] items-center border-b px-5 py-3 text-[12.5px] last:border-b-0">
              <span className="font-mono text-muted-foreground">{clockTime(a.created)}</span>
              <span className="truncate pr-4">{a.question}</span>
              <span className="font-mono text-muted-foreground">{a.model}</span>
              <span className="text-right font-mono tabular-nums" title={a.model_load_s ? `+${a.model_load_s} s to load the model first` : undefined}>
                {a.first_token_s.toFixed(2)} s{a.model_load_s ? "*" : ""}
              </span>
              <span className="text-right font-mono tabular-nums">{a.tokens_per_s} tok/s</span>
              <span className="text-right font-mono tabular-nums">{Math.round(a.search_ms)} ms</span>
              <span className="text-right font-mono tabular-nums">{a.total_s} s</span>
            </div>
          ))}
        </Panel>
        <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
          Most of the waiting time is the model reading the passages (first word). Writing speed is counted in tokens (word pieces) per second, on this computer. The model loads in the background when the app opens, so the first question does not wait for it.
        </p>
      </div>
    </div>
  );
}

/** Round axis steps: 0, 0.5, 1 … GB for memory, 0, 25 … 100 for CPU. */
function ticks([lo, hi]: [number, number]) {
  const step = hi <= 4 ? 0.5 : hi <= 10 ? 2 : 25;
  return Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => +(lo + i * step).toFixed(1));
}

function LiveChart({ title, unit, config, dataKey, points, domain }: { title: string; unit: string; config: ChartConfig; dataKey: "ram" | "cpu"; points: Point[]; domain: [number, number] }) {
  const id = `fill-${dataKey}`;
  return (
    <Panel className="p-5">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-medium">{title}</span>
        <span className="text-[11.5px] text-muted-foreground">last 60 s · {unit}</span>
      </div>
      <ChartContainer config={config} className="mt-3 aspect-auto h-[180px] w-full">
        <AreaChart data={points} margin={{ left: 0, right: 4, top: 6, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={`var(--color-${dataKey})`} stopOpacity={0.35} />
              <stop offset="100%" stopColor={`var(--color-${dataKey})`} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="t" hide />
          <YAxis domain={domain} ticks={ticks(domain)} width={32} tickLine={false} axisLine={false} />
          <ChartTooltip cursor content={<ChartTooltipContent hideLabel indicator="line" />} />
          <Area dataKey={dataKey} type="monotone" stroke={`var(--color-${dataKey})`} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
    </Panel>
  );
}
