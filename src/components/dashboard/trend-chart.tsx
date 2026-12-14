"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { shortDate } from "@/lib/format";

interface Point {
  completedAt: string;
  score: number;
  topCompetitor: number;
}

/**
 * You vs the competitor to beat, on one 0–100 axis. Emphasis encoding:
 * amber is the brand, grey is the competitor; both are direct-labelled.
 */
export function TrendChart({ data, brandName, competitorName }: { data: Point[]; brandName: string; competitorName: string | null }) {
  const rows = data.map((d) => ({ ...d, label: shortDate(d.completedAt) }));
  const last = rows.at(-1);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 text-xs text-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-accent" /> {brandName}
        </span>
        {competitorName && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-muted" /> {competitorName}
          </span>
        )}
      </div>
      <div className="h-[232px] px-2 pt-2" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 12, right: 64, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="rgb(255 255 255 / 0.06)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--color-subtle)", fontSize: 11 }}
              tickMargin={8}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tickLine={false}
              axisLine={false}
              width={36}
              tick={{ fill: "var(--color-subtle)", fontSize: 11, fontFamily: "var(--font-mono)" }}
            />
            <Tooltip content={(props) => <TrendTooltip {...props} brandName={brandName} competitorName={competitorName} />} cursor={{ stroke: "var(--color-line-strong)" }} />
            {competitorName && (
              <Line
                type="monotone"
                dataKey="topCompetitor"
                stroke="var(--color-muted)"
                strokeWidth={1.5}
                dot={false}
                activeDot={{ r: 4, fill: "var(--color-muted)", stroke: "var(--color-surface-1)", strokeWidth: 2 }}
                isAnimationActive={false}
                label={(p: { index?: number; x?: number | string; y?: number | string }) =>
                  p.index === rows.length - 1 ? (
                    <text key="c-label" x={Number(p.x) + 8} y={Number(p.y) + 4} fill="var(--color-muted)" fontSize={11}>
                      {last?.topCompetitor}
                    </text>
                  ) : (
                    <g key={`c-${p.index}`} />
                  )
                }
              />
            )}
            <Line
              type="monotone"
              dataKey="score"
              stroke="var(--color-accent)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4.5, fill: "var(--color-accent)", stroke: "var(--color-surface-1)", strokeWidth: 2 }}
              isAnimationActive={false}
              label={(p: { index?: number; x?: number | string; y?: number | string }) =>
                p.index === rows.length - 1 ? (
                  <text key="b-label" x={Number(p.x) + 8} y={Number(p.y) + 4} fill="var(--color-fg)" fontSize={12} fontWeight={500}>
                    {last?.score}
                  </text>
                ) : (
                  <g key={`b-${p.index}`} />
                )
              }
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* Table view of the same data for screen readers. */}
      <table className="sr-only">
        <caption>Weekly visibility score</caption>
        <thead>
          <tr>
            <th scope="col">Week</th>
            <th scope="col">{brandName}</th>
            {competitorName && <th scope="col">{competitorName}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.completedAt}>
              <th scope="row">{r.label}</th>
              <td>{r.score}</td>
              {competitorName && <td>{r.topCompetitor}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrendTooltip({ active, payload, label, brandName, competitorName }: TooltipContentProps<ValueType, NameType> & { brandName: string; competitorName: string | null }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as Point | undefined;
  if (!row) return null;
  return (
    <div className="rounded-card border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-[0_12px_32px_-8px_rgb(0_0_0/0.7)]">
      <p className="text-subtle">Week of {label}</p>
      <p className="mt-1.5 flex items-center justify-between gap-6">
        <span className="inline-flex items-center gap-1.5 text-muted">
          <span className="size-1.5 rounded-full bg-accent" /> {brandName}
        </span>
        <span className="font-mono text-fg tabular">{row.score}</span>
      </p>
      {competitorName && (
        <p className="mt-1 flex items-center justify-between gap-6">
          <span className="inline-flex items-center gap-1.5 text-muted">
            <span className="size-1.5 rounded-full bg-muted" /> {competitorName}
          </span>
          <span className="font-mono text-fg tabular">{row.topCompetitor}</span>
        </p>
      )}
    </div>
  );
}
