"use client";

import Link from "next/link";
import { ScoreRing } from "@/components/marketing/score-ring";
import type { Fix, ScanRun } from "@/lib/data/types";
import { useFixStatuses, type SavedStatuses } from "@/lib/fixes/use-fix-status";
import { projectedScore } from "@/lib/geo/fixes/generate";
import { scoreBand } from "@/lib/geo/score";
import { Delta, Panel } from "./primitives";

export function ScoreCard({ brandId, latestRun, previousRun, fixes, savedStatuses }: { brandId: string; latestRun: ScanRun; previousRun: ScanRun | null; fixes: Fix[]; savedStatuses?: SavedStatuses | null }) {
  const { statuses } = useFixStatuses(brandId, savedStatuses);
  const fixed = new Set(Object.entries(statuses).filter(([, s]) => s === "fixed").map(([id]) => id));
  const projected = projectedScore(latestRun.score, fixes, fixed);
  const open = fixes.filter((f) => !statuses[f.id]);
  const delta = previousRun ? latestRun.score - previousRun.score : null;

  return (
    <Panel className="flex h-full flex-col p-5" aria-labelledby="score-title">
      <div className="flex items-start justify-between">
        <h2 id="score-title" className="text-sm font-medium">
          Visibility score
        </h2>
        <Delta value={delta} />
      </div>
      <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
        <ScoreRing score={latestRun.score} projected={projected} size={156} stroke={10} label={scoreBand(latestRun.score)} />
        <dl className="grid w-full gap-3 text-[13px] xl:w-auto xl:min-w-[9rem]">
          <div>
            <dt className="text-subtle">Share of voice</dt>
            <dd className="mt-0.5 font-mono text-lg text-fg tabular">{latestRun.shareOfVoice}%</dd>
          </div>
          <div>
            <dt className="text-subtle">Named in</dt>
            <dd className="mt-0.5 text-muted">
              <span className="font-mono text-lg text-fg tabular">{latestRun.brandMentions}</span> of {latestRun.resultsTotal} answers
            </dd>
          </div>
          <div>
            <dt className="text-subtle">Projected</dt>
            <dd className="mt-0.5 text-muted">
              <span className="font-mono text-lg text-fg tabular">{projected}</span>
              {projected > latestRun.score && <span className="ml-1.5 font-mono text-xs text-positive">+{projected - latestRun.score}</span>}
            </dd>
          </div>
        </dl>
      </div>
      <p className="mt-4 border-t border-line pt-3 text-xs text-subtle">
        {open.length ? (
          <>
            <Link href={`/brands/${brandId}/fixes`} className="text-muted underline decoration-line-strong underline-offset-4 hover:text-fg">
              {open.length} open fix{open.length === 1 ? "" : "es"}
            </Link>{" "}
            could add up to {Math.min(100 - projected, open.reduce((a, f) => a + f.projectedLift, 0))} more points.
          </>
        ) : (
          "Every fix is done. The next scan measures the real change."
        )}
      </p>
    </Panel>
  );
}
