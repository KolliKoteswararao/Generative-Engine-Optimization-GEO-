"use client";

import { motion } from "motion/react";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { CitationGap, CitationSource, Competitor } from "@/lib/data/types";
import { SOURCE_LABEL } from "@/lib/geo/classify-source";
import { ENGINE_LABEL } from "@/lib/geo/types";
import { cn } from "@/lib/utils";
import { ENGINE_DOT } from "./primitives";

export function CitationTable({
  gaps,
  competitors,
  totalAnswers,
  brandId,
  targetDomains,
}: {
  gaps: CitationGap[];
  competitors: Competitor[];
  totalAnswers: number;
  brandId: string;
  /** Domains that already have a citation-target fix. */
  targetDomains: string[];
}) {
  const [filter, setFilter] = useState<CitationSource | "all">("all");
  const compName = useMemo(() => new Map(competitors.map((c) => [c.id, c.name])), [competitors]);

  const types = useMemo(() => {
    const counts = new Map<CitationSource, number>();
    for (const g of gaps) counts.set(g.sourceType, (counts.get(g.sourceType) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [gaps]);

  const rows = filter === "all" ? gaps : gaps.filter((g) => g.sourceType === filter);
  const max = Math.max(...gaps.map((g) => g.timesCited), 1);

  return (
    <>
      <div role="tablist" aria-label="Filter by source type" className="flex flex-wrap gap-1 px-5">
        {[["all", gaps.length] as const, ...types].map(([key, count]) => (
          <button
            key={key}
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={cn("relative h-8 rounded-control px-3 text-[13px] transition-colors", filter === key ? "text-fg" : "text-subtle hover:text-muted")}
          >
            {filter === key && <motion.span layoutId="citation-filter" className="absolute inset-0 rounded-control border border-line bg-surface-2" transition={{ duration: 0.18 }} />}
            <span className="relative">
              {key === "all" ? "All gaps" : SOURCE_LABEL[key]} <span className="font-mono text-subtle tabular">{count}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-3 relative overflow-x-auto border-t border-line">
        <table className="w-full min-w-[820px] border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">Sources the AI engines cite that don't mention you, most cited first</caption>
          <thead>
            <tr className="text-left text-subtle">
              <th scope="col" className="border-b border-line px-5 py-3 font-normal">Source</th>
              <th scope="col" className="border-b border-line px-3 py-3 font-normal">Type</th>
              <th scope="col" className="border-b border-line px-3 py-3 font-normal">Times cited</th>
              <th scope="col" className="border-b border-line px-3 py-3 font-normal">Engines</th>
              <th scope="col" className="border-b border-line px-3 py-3 font-normal">Named alongside it</th>
              <th scope="col" className="border-b border-line px-5 py-3 text-right font-normal"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => {
              const hasFix = targetDomains.includes(g.domain);
              const names = g.competitorIds.map((id) => compName.get(id)).filter(Boolean) as string[];
              return (
                <tr key={g.domain}>
                  <th scope="row" className="max-w-[260px] border-b border-line px-5 py-3 text-left font-normal">
                    <a href={g.sampleUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-fg hover:underline">
                      {g.domain}
                      <ExternalLink className="size-3 text-subtle" aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                    {g.sampleTitle && <span className="block truncate text-xs text-subtle">{g.sampleTitle}</span>}
                  </th>
                  <td className="border-b border-line px-3 py-3 text-muted">{SOURCE_LABEL[g.sourceType]}</td>
                  <td className="border-b border-line px-3 py-3">
                    <span className="flex items-center gap-2.5">
                      <span className="font-mono text-fg tabular">{g.timesCited}</span>
                      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                        <span className="block h-full rounded-full bg-fg/60" style={{ width: `${(g.timesCited / max) * 100}%` }} />
                      </span>
                      <span className="text-xs text-subtle">of {totalAnswers}</span>
                    </span>
                  </td>
                  <td className="border-b border-line px-3 py-3">
                    <span className="flex gap-1">
                      {g.engines.map((e) => (
                        <span key={e} title={ENGINE_LABEL[e]} className="inline-flex items-center gap-1 rounded-full border border-line px-1.5 py-0.5 text-[11px] text-muted">
                          <span className={cn("size-1.5 rounded-full", ENGINE_DOT[e])} aria-hidden="true" />
                          {ENGINE_LABEL[e]}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="max-w-[200px] border-b border-line px-3 py-3 text-muted">
                    <span className="line-clamp-2">{names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "") : "—"}</span>
                  </td>
                  <td className="border-b border-line px-5 py-3 text-right">
                    {hasFix ? (
                      <Link href={`/brands/${brandId}/fixes#citation_target:${g.domain}`} className="text-[13px] whitespace-nowrap text-accent hover:underline">
                        See the fix
                      </Link>
                    ) : g.sourceType === "competitor" ? (
                      <span className="text-xs text-subtle">Competitor’s own site</span>
                    ) : (
                      <span className="text-xs text-subtle">Lower priority</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
