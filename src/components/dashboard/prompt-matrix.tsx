"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import type { PromptRow } from "@/lib/data/repo";
import type { Brand, StoredResult } from "@/lib/data/types";
import { ACTIVE_ENGINES, ENGINE_LABEL } from "@/lib/geo/types";
import { AnswerView } from "./answer-view";
import { EngineLabel, RankCell, Sparkline } from "./primitives";

const INTENT_LABEL: Record<string, string> = {
  discovery: "Discovery",
  best_of: "Best of",
  comparison: "Comparison",
  alternatives: "Alternatives",
  how_to: "How to",
  local: "Local",
};

export function PromptMatrix({ rows, brand }: { rows: PromptRow[]; brand: Brand }) {
  const [open, setOpen] = useState<{ result: StoredResult; prompt: string } | null>(null);

  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">Your rank for each tracked prompt on each engine in the latest scan. Select a cell to read the full answer.</caption>
          <thead>
            <tr className="text-left text-subtle">
              <th scope="col" className="border-b border-line px-5 py-3 font-normal">
                Prompt
              </th>
              {ACTIVE_ENGINES.map((e) => (
                <th key={e} scope="col" className="border-b border-line px-3 py-3 font-normal">
                  <EngineLabel engine={e} />
                </th>
              ))}
              <th scope="col" className="border-b border-line px-5 py-3 text-right font-normal">
                8-week trend
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.prompt.id} className="group">
                <th scope="row" className="max-w-[340px] border-b border-line px-5 py-3 text-left font-normal">
                  <span className="block text-fg">{row.prompt.text}</span>
                  <span className="mt-0.5 block text-xs text-subtle">{INTENT_LABEL[row.prompt.intent]}</span>
                </th>
                {ACTIVE_ENGINES.map((e) => {
                  const r = row.cells[e];
                  return (
                    <td key={e} className="border-b border-line px-1.5 py-1.5">
                      {r ? (
                        <button
                          onClick={() => setOpen({ result: r, prompt: row.prompt.text })}
                          className="flex h-10 w-full items-center rounded-control px-1.5 text-left transition-colors hover:bg-surface-2"
                          aria-label={`Read ${ENGINE_LABEL[e]}'s answer to “${row.prompt.text}”`}
                        >
                          <RankCell position={r.brandPosition} mentioned={r.brandMentioned} cited={r.brandCited} />
                        </button>
                      ) : (
                        <span className="px-1.5 text-subtle">No data</span>
                      )}
                    </td>
                  );
                })}
                <td className="border-b border-line px-5 py-3">
                  <Sparkline
                    values={row.trend}
                    width={96}
                    height={24}
                    className="ml-auto"
                    stroke="var(--color-muted)"
                    label={`Answer score for this prompt over 8 weeks: ${row.trend.join(", ")}`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? `“${open.prompt}”` : ""}
        description={open ? `${ENGINE_LABEL[open.result.engine]}'s answer in the latest scan` : undefined}
      >
        {open && <AnswerView result={open.result} brand={brand} />}
      </Sheet>
    </>
  );
}
