"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, ExternalLink, Lock, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ScoreRing } from "@/components/marketing/score-ring";
import { CopyButton } from "@/components/ui/copy-button";
import type { Fix, FixStatus, FixType } from "@/lib/data/types";
import { useFixStatuses, type SavedStatuses } from "@/lib/fixes/use-fix-status";
import { SOURCE_LABEL } from "@/lib/geo/classify-source";
import { projectedScore } from "@/lib/geo/fixes/generate";
import { cn } from "@/lib/utils";
import { Meter, Panel } from "./primitives";

const TYPE_LABEL: Record<FixType, string> = {
  json_ld: "Schema",
  faq: "FAQ schema",
  llms_txt: "llms.txt",
  citation_target: "Citation target",
  content_gap: "Content",
  entity_consistency: "Consistency",
};

const EFFORT_LABEL = { low: "Under an hour", medium: "A few hours", high: "Ongoing" } as const;

type Filter = "open" | "fixed" | "dismissed";

export function FixBoard({ brandId, fixes, score, savedStatuses, locked = false }: { brandId: string; fixes: Fix[]; score: number; savedStatuses?: SavedStatuses | null; /** Free plan: payloads were stripped on the server. */ locked?: boolean }) {
  const { statusOf, setStatus, statuses, error } = useFixStatuses(brandId, savedStatuses);
  const [filter, setFilter] = useState<Filter>("open");
  const [expanded, setExpanded] = useState<string | null>(null);

  // Deep link from the citations page: /fixes#citation_target:g2.com
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const match = fixes.find((f) => f.dedupeKey === hash);
    if (!match) return;
    setFilter(statusOf(match.id) === "open" ? "open" : (statusOf(match.id) as Filter));
    setExpanded(match.id);
    window.setTimeout(() => document.getElementById(`fix-${match.id}`)?.scrollIntoView({ block: "center" }), 60);
    // Runs once, on first load only.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fixedIds = new Set(Object.entries(statuses).filter(([, s]) => s === "fixed").map(([id]) => id));
  const projected = projectedScore(score, fixes, fixedIds);
  const counts: Record<Filter, number> = { open: 0, fixed: 0, dismissed: 0 };
  for (const f of fixes) counts[statusOf(f.id) as Filter]++;
  const visible = fixes.filter((f) => statusOf(f.id) === filter);

  function change(fix: Fix, status: FixStatus) {
    setStatus(fix.id, status);
    if (expanded === fix.id) setExpanded(null);
  }

  return (
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div role="tablist" aria-label="Fix status" className="mb-3 flex gap-1">
          {(["open", "fixed", "dismissed"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn("relative h-8 rounded-control px-3 text-[13px] capitalize transition-colors", filter === f ? "text-fg" : "text-subtle hover:text-muted")}
            >
              {filter === f && <motion.span layoutId="fix-filter" className="absolute inset-0 rounded-control border border-line bg-surface-2" transition={{ duration: 0.18 }} />}
              <span className="relative">
                {f} <span className="font-mono text-subtle tabular">{counts[f]}</span>
              </span>
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mb-3 rounded-control border border-danger/30 bg-danger/5 px-3 py-2.5 text-sm text-fg">
            {error}
          </p>
        )}
        <ul className="grid gap-2">
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((fix) => (
              <motion.li
                key={fix.id}
                id={`fix-${fix.id}`}
                className="min-w-0"
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
                transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
              >
                <FixCard
                  fix={fix}
                  status={statusOf(fix.id)}
                  expanded={expanded === fix.id}
                  onToggle={() => setExpanded((e) => (e === fix.id ? null : fix.id))}
                  onChange={(s) => change(fix, s)}
                  locked={locked}
                />
              </motion.li>
            ))}
          </AnimatePresence>
          {visible.length === 0 && (
            <li className="rounded-panel border border-dashed border-line px-6 py-10 text-center text-sm text-muted">
              {filter === "open" ? "Every fix is done or dismissed. The next weekly scan will show the effect." : filter === "fixed" ? "Nothing marked as fixed yet. Start with the first open fix: it’s the best return for the effort." : "Nothing dismissed."}
            </li>
          )}
        </ul>
      </div>

      <Panel className="order-first p-5 xl:sticky xl:top-6 xl:order-none" aria-labelledby="projection-title">
        <div className="flex items-center gap-5 xl:block">
          <div className="shrink-0 xl:mt-4 xl:flex xl:justify-center">
            <span className="xl:hidden">
              <ScoreRing score={score} projected={projected} size={96} stroke={7} label="" />
            </span>
            <span className="hidden xl:block">
              <ScoreRing score={score} projected={projected} size={164} stroke={10} label={projected > score ? `Now ${score}` : "Current"} />
            </span>
          </div>
          <div className="min-w-0 flex-1 xl:mt-4">
            <h2 id="projection-title" className="text-sm font-medium xl:sr-only">
              Projected score
            </h2>
            <p className="mt-1 text-sm text-muted xl:mt-0 xl:text-center">
              {projected > score ? (
                <>
                  Fixes done so far could take you from <span className="font-mono text-fg tabular">{score}</span> to{" "}
                  <span className="font-mono text-fg tabular">{projected}</span>.
                </>
              ) : (
                "Mark fixes as done to see where your score is heading."
              )}
            </p>
            <div className="mt-3 xl:mt-5 xl:border-t xl:border-line xl:pt-4">
              <div className="flex justify-between text-[13px]">
                <span className="text-muted">Done</span>
                <span className="font-mono text-fg tabular">
                  {counts.fixed}/{fixes.length}
                </span>
              </div>
              <Meter value={counts.fixed} max={fixes.length} className="mt-2" />
            </div>
          </div>
        </div>
        <p className="mt-4 hidden text-xs leading-relaxed text-subtle xl:block">Lifts are estimates from how often each gap shows up. The next weekly scan measures the real change.</p>
      </Panel>
    </div>
  );
}

function FixCard({ fix, status, expanded, onToggle, onChange, locked }: { fix: Fix; status: FixStatus; expanded: boolean; onToggle: () => void; onChange: (s: FixStatus) => void; locked: boolean }) {
  const isFixed = status === "fixed";
  const panelId = `fix-body-${fix.id}`;

  return (
    <div className={cn("rounded-panel border bg-surface-1 transition-colors", expanded ? "border-line-strong" : "border-line")}>
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <button
          type="button"
          role="checkbox"
          aria-checked={isFixed}
          aria-label={isFixed ? `Mark “${fix.title}” as not fixed` : `Mark “${fix.title}” as fixed`}
          onClick={() => onChange(isFixed ? "open" : "fixed")}
          className={cn(
            "mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border transition-colors duration-100",
            isFixed ? "border-accent bg-accent text-accent-ink" : "border-line-strong hover:border-accent/70",
          )}
        >
          <motion.span initial={false} animate={{ scale: isFixed ? 1 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 28 }}>
            <Check className="size-3.5" strokeWidth={3} />
          </motion.span>
        </button>

        <div className="min-w-0 flex-1">
          <button type="button" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId} className="flex w-full items-start justify-between gap-3 text-left">
            <span className="min-w-0">
              <span className={cn("block text-[15px] font-medium tracking-[-0.01em]", isFixed ? "text-muted line-through decoration-subtle" : "text-fg")}>{fix.title}</span>
              <span className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full border border-line px-2 py-0.5 text-muted">{TYPE_LABEL[fix.type]}</span>
                <span className="rounded-full border border-line px-2 py-0.5 text-subtle">{EFFORT_LABEL[fix.effort]}</span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <span className="font-mono text-sm text-positive tabular" title="Estimated score lift">
                +{fix.projectedLift}
              </span>
              <ChevronDown className={cn("size-4 text-subtle transition-transform duration-200", expanded && "rotate-180")} aria-hidden="true" />
            </span>
          </button>

          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                id={panelId}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
                className="overflow-hidden"
              >
                <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-muted">{fix.description}</p>
                <div className="mt-4">
                  {locked ? <LockedPayload /> : <FixPayloadView fix={fix} />}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {status === "open" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onChange("fixed")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-control bg-accent px-3 text-[13px] font-medium text-accent-ink hover:bg-[#f6c464]"
                      >
                        <Check className="size-3.5" /> Mark as fixed
                      </button>
                      <button type="button" onClick={() => onChange("dismissed")} className="h-8 rounded-control px-3 text-[13px] text-muted hover:bg-surface-2 hover:text-fg">
                        Dismiss
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => onChange("open")} className="inline-flex h-8 items-center gap-1.5 rounded-control px-3 text-[13px] text-muted hover:bg-surface-2 hover:text-fg">
                      <Undo2 className="size-3.5" /> Move back to open
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function LockedPayload() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-line-strong bg-surface-2 px-4 py-3.5">
      <p className="flex items-center gap-2 text-sm text-muted">
        <Lock className="size-4 shrink-0 text-subtle" aria-hidden="true" />
        The ready-to-paste code and outreach targets are part of Pro.
      </p>
      <Link href="/settings/billing" className="text-[13px] font-medium text-accent hover:underline">
        Unlock fixes
      </Link>
    </div>
  );
}

function FixPayloadView({ fix }: { fix: Fix }) {
  const p = fix.payload;
  if (p.kind === "code") {
    return (
      <div className="overflow-hidden rounded-card border border-line bg-bg">
        <div className="flex items-center justify-between gap-3 border-b border-line py-1.5 pr-1.5 pl-3">
          <span className="font-mono text-[11px] text-subtle">{p.filename}</span>
          <CopyButton text={p.content} />
        </div>
        <pre className="max-h-[360px] overflow-auto p-3 font-mono text-[12px] leading-[1.7] text-muted">
          <code>{p.content}</code>
        </pre>
      </div>
    );
  }
  if (p.kind === "target") {
    const t = p.target;
    return (
      <div className="rounded-card border border-line bg-bg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a href={t.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sm text-fg hover:underline">
            {t.domain}
            <ExternalLink className="size-3.5 text-subtle" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <span className="text-xs text-subtle">{SOURCE_LABEL[t.sourceType]}</span>
        </div>
        <p className="mt-3 text-[13px] text-subtle">What to do</p>
        <p className="mt-1 text-sm text-fg">{t.action}</p>
        <div className="mt-3">
          <CopyButton text={`${t.domain}\n${t.url}\n\n${t.action}`} label="Copy task" />
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-card border border-line bg-bg p-4">
      <p className="text-[13px] text-subtle">Page outline</p>
      <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-sm text-fg marker:font-mono marker:text-subtle">
        {p.outline.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <div className="mt-3">
        <CopyButton text={p.outline.map((l, i) => `${i + 1}. ${l}`).join("\n")} label="Copy outline" />
      </div>
    </div>
  );
}
