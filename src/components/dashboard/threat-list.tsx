import { ChevronRight, ShieldCheck } from "lucide-react";
import type { Competitor, Threat, TrackedPrompt } from "@/lib/data/types";
import { ordinal, plural } from "@/lib/format";
import { ENGINE_LABEL } from "@/lib/geo/types";
import { Delta } from "./primitives";

type Item = Threat & { competitor: Competitor };

/** Who took answers from the brand this week, and exactly where. */
export function ThreatList({ threats, prompts, brandName, limit = 4 }: { threats: Item[]; prompts: TrackedPrompt[]; brandName: string; limit?: number }) {
  const promptText = new Map(prompts.map((p) => [p.id, p.text]));

  if (threats.length === 0) {
    return (
      <div className="flex items-start gap-3 px-5 py-6">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-positive" aria-hidden="true" />
        <div>
          <p className="text-sm text-fg">No competitor took an answer from you this week.</p>
          <p className="mt-1 text-[13px] text-subtle">You held every spot you had last week. Keep the streak going with an open fix.</p>
        </div>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line">
      {threats.slice(0, limit).map((t) => (
        <li key={t.competitorId}>
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 transition-colors hover:bg-surface-2/60 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 shrink-0 text-subtle transition-transform duration-150 group-open:rotate-90" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-fg">{t.competitor.name}</span>
                <span className="block text-[13px] text-muted">Took {plural(t.takenAnswers.length, "answer")} from you</span>
              </span>
              <span className="hidden text-xs text-subtle sm:inline">Score</span>
              <span className="font-mono text-sm text-fg tabular">{t.score}</span>
              <Delta value={t.scoreDelta} className="w-12 justify-end" />
            </summary>
            <ul className="grid gap-2 px-5 pb-4 pl-12">
              {t.takenAnswers.map((a) => (
                <li key={`${a.promptId}:${a.engine}`} className="text-[13px]">
                  <p className="text-fg">“{promptText.get(a.promptId)}”</p>
                  <p className="mt-0.5 text-subtle">
                    {ENGINE_LABEL[a.engine]}: {t.competitor.name} ranked {ordinal(a.theirPosition)}.{" "}
                    {brandName} went from {a.yourPreviousPosition ? ordinal(a.yourPreviousPosition) : "unranked"} to{" "}
                    {a.yourPosition ? ordinal(a.yourPosition) : "not named"}.
                  </p>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
