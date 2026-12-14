import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { ENGINE_LABEL, type Engine } from "@/lib/geo/types";
import { cn } from "@/lib/utils";

export function Panel({ className, children, ...props }: React.ComponentProps<"section">) {
  return (
    <section className={cn("min-w-0 rounded-panel border border-line bg-surface-1", className)} {...props}>
      {children}
    </section>
  );
}

export function PanelHeader({ title, description, action, id }: { title: string; description?: string; action?: React.ReactNode; id?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pt-5">
      <div className="min-w-0">
        <h2 id={id} className="text-sm font-medium text-fg">
          {title}
        </h2>
        {description && <p className="mt-1 text-[13px] text-subtle">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Week-over-week change. Colour is always paired with an arrow and a sign. */
export function Delta({ value, suffix = "", className, label = "vs last week" }: { value: number | null; suffix?: string; className?: string; label?: string }) {
  if (value === null) return <span className={cn("text-xs text-subtle", className)}>No previous scan</span>;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  const tone = value > 0 ? "text-positive" : value < 0 ? "text-danger" : "text-subtle";
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-mono text-xs tabular", tone, className)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {value > 0 ? "+" : ""}
      {value}
      {suffix}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export const ENGINE_DOT: Record<Engine, string> = {
  openai: "bg-engine-openai",
  perplexity: "bg-engine-perplexity",
  gemini: "bg-engine-gemini",
  claude: "bg-engine-claude",
};

export function EngineLabel({ engine, className }: { engine: Engine; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", ENGINE_DOT[engine])} aria-hidden="true" />
      {ENGINE_LABEL[engine]}
    </span>
  );
}

/** Single-series sparkline. The last point gets a marker; values are 0–100. */
export function Sparkline({
  values,
  className,
  stroke = "var(--color-muted)",
  height = 32,
  width = 120,
  label,
}: {
  values: number[];
  className?: string;
  stroke?: string;
  height?: number;
  width?: number;
  label: string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 8);
  const pad = 3;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = values.length - 1;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className={className} role="img" aria-label={label}>
      <path d={d} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last] ?? 0)} r={2.5} fill={stroke} stroke="var(--color-surface-1)" strokeWidth={2} />
    </svg>
  );
}

export function RankCell({ position, mentioned, cited }: { position: number | null; mentioned: boolean; cited?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {position ? (
        <span className="font-mono text-positive tabular">#{position}</span>
      ) : mentioned ? (
        <span className="text-fg">Named</span>
      ) : (
        <span className="text-subtle">Not named</span>
      )}
      {cited && (
        <span className="rounded-[4px] border border-line px-1 text-[10px] text-muted" title="Your site was cited as a source">
          cited
        </span>
      )}
    </span>
  );
}

export function Meter({ value, max, className, tone = "accent" }: { value: number; max: number; className?: string; tone?: "accent" | "neutral" }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-surface-3", className)} aria-hidden="true">
      <div className={cn("h-full rounded-full transition-[width] duration-300", tone === "accent" ? "bg-accent" : "bg-fg/60")} style={{ width: `${pct}%` }} />
    </div>
  );
}
