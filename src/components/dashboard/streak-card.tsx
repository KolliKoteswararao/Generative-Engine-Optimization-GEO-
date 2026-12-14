"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import type { Fix } from "@/lib/data/types";
import { useFixStatuses, type SavedStatuses } from "@/lib/fixes/use-fix-status";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Meter, Panel, PanelHeader } from "./primitives";

interface Week {
  completedAt: string;
  score: number;
}

/**
 * GEO Health Streak: consecutive weeks the score held or rose, plus progress
 * through the fix list. Ticking a fix here updates every view instantly.
 */
export function StreakCard({ brandId, history, streakWeeks, fixes, savedStatuses }: { brandId: string; history: Week[]; streakWeeks: number; fixes: Fix[]; savedStatuses?: SavedStatuses | null }) {
  const { statusOf, setStatus, error } = useFixStatuses(brandId, savedStatuses);
  const done = fixes.filter((f) => statusOf(f.id) === "fixed").length;
  const next = fixes.filter((f) => statusOf(f.id) === "open").slice(0, 3);

  return (
    <Panel className="flex h-full flex-col" aria-labelledby="streak-title">
      <PanelHeader id="streak-title" title="GEO health streak" description="Weeks in a row your score held or rose." />
      <div className="flex items-end gap-4 px-5 pt-4">
        <p className="font-mono text-[44px] leading-none font-medium tracking-[-0.04em] tabular">{streakWeeks}</p>
        <p className="pb-1 text-sm text-muted">week{streakWeeks === 1 ? "" : "s"}</p>
      </div>
      {streakWeeks === 0 && history.length > 1 && (
        <p className="mt-2 px-5 text-[13px] text-muted">
          Your score fell {Math.abs((history.at(-1)?.score ?? 0) - (history.at(-2)?.score ?? 0))} points last week. Finish a fix to start a new streak.
        </p>
      )}
      <ol className="mt-4 flex gap-1.5 px-5" aria-label="Last 8 weeks">
        {history.map((w, i) => {
          const prev = history[i - 1];
          const held = prev ? w.score >= prev.score - 2 : null;
          return (
            <li
              key={w.completedAt}
              title={`Week of ${shortDate(w.completedAt)}: ${w.score}${prev ? ` (${w.score - prev.score >= 0 ? "+" : ""}${w.score - prev.score})` : ""}`}
              className={cn("h-2 flex-1 rounded-full", held === null ? "bg-surface-3" : held ? "bg-accent" : "bg-surface-3 ring-1 ring-danger/50 ring-inset")}
            >
              <span className="sr-only">
                Week of {shortDate(w.completedAt)}: score {w.score}, {held === null ? "first week" : held ? "held" : "dropped"}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 border-t border-line px-5 pt-4">
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-muted">Fixes done</span>
          <span className="font-mono text-fg tabular">
            {done}/{fixes.length}
          </span>
        </div>
        <Meter value={done} max={fixes.length} className="mt-2" />
      </div>

      <ul className="mt-3 grid gap-0.5 px-3 pb-3">
        {next.map((f) => (
          <li key={f.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-control px-2 py-2 hover:bg-surface-2">
              <input type="checkbox" className="peer sr-only" checked={false} onChange={() => setStatus(f.id, "fixed")} />
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] border border-line-strong peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
              >
                <Check className="size-3 opacity-0" />
              </span>
              <span className="flex-1 text-[13px] text-fg">{f.title}</span>
              <span className="font-mono text-xs text-subtle tabular">+{f.projectedLift}</span>
            </label>
          </li>
        ))}
        {next.length === 0 && <li className="px-2 py-2 text-[13px] text-subtle">No open fixes left.</li>}
      </ul>
      <div className="mt-auto border-t border-line px-5 py-3">
        <Link href={`/brands/${brandId}/fixes`} className="text-[13px] text-muted hover:text-fg">
          See all fixes
        </Link>
      </div>
      {error && (
        <p role="alert" className="mx-5 mb-4 text-[13px] text-danger">
          {error}
        </p>
      )}
    </Panel>
  );
}
