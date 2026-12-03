import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Cpu, Gauge, MemoryStick, Search, Timer, Zap } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { recentAnswers } from "@/data/sample";
import { PageHeader, Panel, SampleBadge, SectionTitle, Stat } from "@/components/app/common";

type Point = { t: number; ram: number; cpu: number };
const WINDOW = 60; // seconds shown

const ramConfig = { ram: { label: "Memory (GB)", color: "var(--chart-1)" } } satisfies ChartConfig;
const cpuConfig = { cpu: { label: "CPU (%)", color: "var(--chart-2)" } } satisfies ChartConfig;

/** Simulated live readings: idle with a short burst every ~12 s (an answer being written). */
function sample(t: number): Point {
  const burst = t % 12 < 2;
  const cpu = burst ? 70 + Math.random() * 25 : 3 + Math.random() * 6;
  const ram = 1.62 + (burst ? 0.08 : 0) + Math.random() * 0.02;
  return { t, ram: +ram.toFixed(3), cpu: Math.round(cpu) };
}

export function Performance() {
  const [points, setPoints] = useState<Point[]>(() => Array.from({ length: WINDOW }, (_, i) => sample(i)));

  useEffect(() => {
    const id = window.setInterval(() => {
      setPoints((p) => [...p.slice(1), sample(p[p.length - 1].t + 1)]);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const now = points[points.length - 1];
  const avg = (k: keyof (typeof recentAnswers)[number]) =>
    recentAnswers.reduce((s, a) => s + (a[k] as number), 0) / recentAnswers.length;

  return (
    <div className="mx-auto max-w-[1080px] px-10 py-10">
      <PageHeader title="Performance" subtitle="How the local AI behaves on this computer, live." actions={<SampleBadge />} />

      <div className="grid grid-cols-6 gap-3">
        <Stat icon={<MemoryStick className="size-3.5" />} label="Memory" value={now.ram.toFixed(2)} unit="GB" hint="App + model" />
        <Stat icon={<Cpu className="size-3.5" />} label="CPU" value={String(now.cpu)} unit="%" hint="8 threads" />
        <Stat icon={<Gauge className="size-3.5" />} label="Model load" value="1.31" unit="s" hint="Q4_K_M, at start" />
        <Stat icon={<Timer className="size-3.5" />} label="First word" value={avg("firstTokenS").toFixed(2)} unit="s" hint="Average" />
        <Stat icon={<Zap className="size-3.5" />} label="Writing" value={avg("tokensPerS").toFixed(1)} unit="tok/s" hint="Average" />
        <Stat icon={<Search className="size-3.5" />} label="Search" value={avg("searchMs").toFixed(0)} unit="ms" hint="MiniLM + BM25" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <LiveChart title="Memory" unit="GB" config={ramConfig} dataKey="ram" points={points} domain={[0, 2.5]} />
        <LiveChart title="CPU" unit="%" config={cpuConfig} dataKey="cpu" points={points} domain={[0, 100]} />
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
          {recentAnswers.map((a) => (
            <div key={a.time} className="grid grid-cols-[70px_1fr_90px_100px_100px_90px_80px] items-center border-b px-5 py-3 text-[12.5px] last:border-b-0">
              <span className="font-mono text-muted-foreground">{a.time}</span>
              <span className="truncate pr-4">{a.question}</span>
              <span className="font-mono text-muted-foreground">{a.model}</span>
              <span className="text-right font-mono tabular-nums">{a.firstTokenS.toFixed(2)} s</span>
              <span className="text-right font-mono tabular-nums">{a.tokensPerS} tok/s</span>
              <span className="text-right font-mono tabular-nums">{a.searchMs} ms</span>
              <span className="text-right font-mono tabular-nums">{a.totalS} s</span>
            </div>
          ))}
        </Panel>
        <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
          Most of the waiting time is the model reading the three passages (first word). Writing itself runs at about 70 tokens (word pieces) per second on the 4-bit model.
        </p>
      </div>
    </div>
  );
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
          <YAxis domain={domain} width={32} tickLine={false} axisLine={false} tickCount={4} />
          <ChartTooltip cursor content={<ChartTooltipContent hideLabel indicator="line" />} />
          <Area dataKey={dataKey} type="monotone" stroke={`var(--color-${dataKey})`} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
    </Panel>
  );
}
