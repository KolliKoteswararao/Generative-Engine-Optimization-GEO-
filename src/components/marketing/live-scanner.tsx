"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Link2, Loader2, Lock, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { ScanAnswerEvent, ScanResultEvent, ScanStartEvent } from "@/lib/geo/scan-events";
import { ENGINE_LABEL, type Engine } from "@/lib/geo/types";
import { cn } from "@/lib/utils";
import { RadarScope, type Blip } from "./radar-scope";
import { ScoreRing } from "./score-ring";
import { useQuickScan, type ScanInput, type ScanState } from "./use-quick-scan";

const ENGINE_DOT: Record<Engine, string> = {
  openai: "bg-engine-openai",
  perplexity: "bg-engine-perplexity",
  gemini: "bg-engine-gemini",
  claude: "bg-engine-claude",
};

const swap = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.24, ease: [0.2, 0, 0, 1] as const },
};

export function LiveScanner() {
  const { state, run, reset } = useQuickScan();
  const [values, setValues] = useState<ScanInput>({ brand: "", website: "", keyword: "" });
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof ScanInput, string>>>({});
  const focusOnEnter = useRef(false);

  const blips = useMemo(() => buildBlips(state), [state]);
  const errors = { ...state.fieldErrors, ...localErrors };

  function update(field: keyof ScanInput) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setValues((v) => ({ ...v, [field]: value }));
      // Clear an error as soon as the person starts fixing it.
      setLocalErrors((errs) => ({ ...errs, [field]: undefined }));
    };
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: Partial<Record<keyof ScanInput, string>> = {};
    if (!values.brand.trim()) next.brand = "Enter your brand name";
    if (!values.website.trim()) next.website = "Enter your website";
    if (values.keyword.trim().length < 2) next.keyword = "Enter what you sell";
    setLocalErrors(next);
    const first = (Object.keys(next) as (keyof ScanInput)[])[0];
    if (first) {
      document.querySelector<HTMLInputElement>(`#scan [name="${first}"]`)?.focus();
      return;
    }
    void run(values);
  }

  function onReset() {
    focusOnEnter.current = true;
    reset();
  }

  return (
    <section
      id="scan"
      aria-label="Free AI visibility scan"
      className="scroll-mt-24 overflow-hidden rounded-panel border border-line bg-surface-1 shadow-[0_1px_0_rgb(255_255_255/0.04)_inset,0_40px_80px_-40px_rgb(0_0_0/0.8)]"
    >
      <PanelHeader state={state} />

      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-h-[380px] border-line p-5 sm:p-7 md:border-r">
          <AnimatePresence mode="wait" initial={false}>
            {state.phase === "idle" && (
              <motion.form
                key="form"
                {...swap}
                onSubmit={onSubmit}
                onAnimationComplete={() => {
                  if (!focusOnEnter.current) return;
                  focusOnEnter.current = false;
                  document.getElementById("scan-brand")?.focus();
                }}
                className="grid gap-4"
                noValidate
              >
                <div className="mb-1">
                  <h2 className="text-lg font-medium tracking-[-0.01em]">Check your brand in 15 seconds</h2>
                  <p className="mt-1 text-sm text-muted">We ask the AI engines three buyer questions and see who they recommend.</p>
                </div>
                <Field
                  id="scan-brand"
                  name="brand"
                  label="Brand name"
                  placeholder="Acme"
                  autoComplete="organization"
                  required
                  maxLength={80}
                  value={values.brand}
                  onChange={update("brand")}
                  error={errors.brand}
                />
                <Field
                  name="website"
                  label="Website"
                  placeholder="acme.com"
                  inputMode="url"
                  autoComplete="url"
                  required
                  maxLength={200}
                  value={values.website}
                  onChange={update("website")}
                  error={errors.website}
                />
                <Field
                  name="keyword"
                  label="What you sell"
                  placeholder="CRM software"
                  hint="The category buyers ask about, like “CRM software” or “dental clinic in Pune”."
                  required
                  maxLength={80}
                  value={values.keyword}
                  onChange={update("keyword")}
                  error={errors.keyword}
                />
                <Button type="submit" size="lg" className="mt-1 w-full">
                  Run free scan
                </Button>
                <p className="text-center text-xs text-subtle">No account needed.</p>
              </motion.form>
            )}

            {state.phase === "scanning" && (
              <motion.div key="progress" {...swap}>
                <ScanProgress state={state} />
              </motion.div>
            )}

            {state.phase === "done" && state.result && state.start && (
              <motion.div key="result" {...swap}>
                <ScanSummary result={state.result} start={state.start} onReset={onReset} />
              </motion.div>
            )}

            {state.phase === "error" && (
              <motion.div key="error" {...swap} role="alert" className="grid h-full content-center gap-4">
                <h2 className="text-lg font-medium">The scan didn’t finish</h2>
                <p className="text-sm text-muted">{state.error}</p>
                <Button variant="secondary" onClick={onReset} className="w-fit">
                  <RotateCcw /> Run the scan again
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="relative grid place-items-center border-t border-line p-6 md:border-t-0">
          <RadarScope phase={state.phase} blips={blips} />
          <p className="mt-2 text-center text-xs text-subtle">Closer to the centre means the engine ranked that brand higher.</p>
        </div>
      </div>

      {state.start && (state.phase === "scanning" || state.phase === "done") && (
        <AnswerMatrix start={state.start} answers={state.answers} scanning={state.phase === "scanning"} />
      )}

      {state.phase === "done" && state.result && state.start && (
        <CompetitorBoard result={state.result} brand={state.start.brand} />
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- header */

function PanelHeader({ state }: { state: ScanState }) {
  return (
    <div className="flex h-12 items-center justify-between gap-3 border-b border-line px-5 sm:px-7">
      <div className="flex items-center gap-2.5 text-[13px] text-muted">
        <span className={cn("size-1.5 rounded-full", state.phase === "scanning" ? "bg-accent animate-pulse" : state.phase === "done" ? "bg-positive" : "bg-subtle")} />
        {state.phase === "scanning" && state.start ? `Scanning ${state.start.domain}` : state.phase === "done" && state.start ? `Results for ${state.start.domain}` : "Free AI visibility scan"}
      </div>
      <div className="flex items-center gap-3">
        {state.start?.isMock && (
          <span title="These answers are simulated, not from real AI engines." className="rounded-full border border-line px-2 py-0.5 text-[11px] text-subtle">
            Demo data
          </span>
        )}
        <Elapsed state={state} />
      </div>
    </div>
  );
}

function Elapsed({ state }: { state: ScanState }) {
  const [now, setNow] = useState(0);
  const [endedAt, setEndedAt] = useState<number | null>(null);

  useEffect(() => {
    if (state.phase !== "scanning") return;
    setEndedAt(null);
    let raf = 0;
    const tick = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setEndedAt(performance.now());
    };
  }, [state.phase]);

  if (!state.startedAt || state.phase === "idle") return null;
  const ms = Math.max(0, (endedAt ?? now) - state.startedAt);
  return <span className="font-mono text-xs text-subtle tabular">{(ms / 1000).toFixed(1)}s</span>;
}

/* -------------------------------------------------------------- progress */

function ScanProgress({ state }: { state: ScanState }) {
  const total = (state.start?.prompts.length ?? 3) * (state.start?.engines.length ?? 2);
  const done = state.answers.length;
  return (
    <div className="grid gap-6">
      <div>
        <h2 className="text-lg font-medium tracking-[-0.01em]">Asking the engines about {state.start?.brand ?? "your brand"}</h2>
        <p className="mt-1 text-sm text-muted">
          <span className="font-mono tabular text-fg">{done}</span> of <span className="font-mono tabular">{total}</span> answers read
        </p>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3">
          <motion.div
            className="h-full rounded-full bg-accent"
            initial={{ width: "4%" }}
            animate={{ width: `${Math.max(4, (done / total) * 92 + (state.result ? 8 : 0))}%` }}
            transition={{ type: "spring", stiffness: 80, damping: 20 }}
          />
        </div>
      </div>

      <ol className="grid gap-2.5" aria-live="polite">
        <AnimatePresence initial={false}>
          {state.steps.map((step) => (
            <motion.li
              key={step.id}
              layout
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-2.5 text-sm"
            >
              {step.status === "running" ? (
                <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
              ) : (
                <Check className="size-4 text-positive" aria-hidden="true" />
              )}
              <span className={step.status === "running" ? "text-fg" : "text-muted"}>{step.label}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </div>
  );
}

/* --------------------------------------------------------------- summary */

function ScanSummary({ result, start, onReset }: { result: ScanResultEvent; start: ScanStartEvent; onReset: () => void }) {
  const ahead = result.competitors.filter((c) => c.mentions > result.brandMentions).length;
  const rows = [
    { label: "Named in answers", value: result.breakdown.mention },
    { label: "Rank when named", value: result.breakdown.position },
    { label: "Your site cited", value: result.breakdown.citation },
    { label: "Tone of mentions", value: result.breakdown.sentiment },
  ];

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-6">
        <ScoreRing score={result.score} size={148} stroke={9} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-subtle">{result.band}</p>
          <h2 className="mt-1 text-xl font-medium tracking-[-0.02em] text-balance">
            AI named {start.brand} in {result.brandMentions} of {result.answersTotal} answers.
          </h2>
          <p className="mt-2 text-sm text-muted">
            {ahead === 0
              ? "No tracked competitor beat you on these questions. Lock it in with weekly tracking."
              : `${ahead} competitor${ahead === 1 ? " was" : "s were"} recommended more often than you.`}
          </p>
        </div>
      </div>

      <dl className="grid gap-2.5">
        {rows.map((row, i) => (
          <div key={row.label} className="grid grid-cols-[minmax(0,9rem)_1fr_2.75rem] items-center gap-3 text-[13px]">
            <dt className="text-muted">{row.label}</dt>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <motion.div
                className="h-full rounded-full bg-fg/70"
                initial={{ width: 0 }}
                animate={{ width: `${Math.round(row.value * 100)}%` }}
                transition={{ delay: 0.25 + i * 0.06, type: "spring", stiffness: 70, damping: 18 }}
              />
            </div>
            <dd className="text-right font-mono text-fg tabular">{Math.round(row.value * 100)}%</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-2">
        <Link href={`/login?scan=${result.scanId}`} className={buttonVariants({ size: "lg" })}>
          Unlock the full report
        </Link>
        <Button variant="ghost" size="lg" onClick={onReset}>
          Scan another brand
        </Button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- matrix */

function AnswerMatrix({ start, answers, scanning }: { start: ScanStartEvent; answers: ScanAnswerEvent[]; scanning: boolean }) {
  const engines: Engine[] = [...start.engines, ...start.lockedEngines];
  const find = (pi: number, e: Engine) => answers.find((a) => a.promptIndex === pi && a.engine === e);

  return (
    <div className="border-t border-line px-5 py-5 sm:px-7">
      <h3 className="text-sm font-medium">Where you showed up</h3>
      <div className="mt-3 relative overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">Your rank for each buyer question on each AI engine</caption>
          <thead>
            <tr>
              <th scope="col" className="w-[44%] pb-2 text-left font-normal text-subtle">Buyer question</th>
              {engines.map((e) => (
                <th key={e} scope="col" className="pb-2 text-left font-normal text-subtle">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("size-1.5 rounded-full", ENGINE_DOT[e])} aria-hidden="true" />
                    {ENGINE_LABEL[e]}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {start.prompts.map((prompt, pi) => (
              <tr key={prompt}>
                <th scope="row" className="truncate border-t border-line py-2.5 pr-4 text-left font-normal text-fg">
                  {prompt}
                </th>
                {engines.map((e) => {
                  const locked = start.lockedEngines.includes(e);
                  const a = find(pi, e);
                  return (
                    <td key={e} className="border-t border-line py-2.5">
                      {locked ? (
                        <span className="inline-flex items-center gap-1.5 text-subtle">
                          <Lock className="size-3.5" aria-hidden="true" /> Pro
                        </span>
                      ) : a ? (
                        <AnswerCell answer={a} />
                      ) : scanning ? (
                        <span className="inline-flex items-center gap-1.5 text-subtle">
                          <span className="size-1.5 animate-pulse rounded-full bg-accent" aria-hidden="true" /> Asking
                        </span>
                      ) : (
                        <span className="text-subtle">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AnswerCell({ answer }: { answer: ScanAnswerEvent }) {
  return (
    <motion.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="inline-flex items-center gap-1.5">
      {answer.brandPosition ? (
        <span className="font-mono text-positive tabular">#{answer.brandPosition}</span>
      ) : answer.brandMentioned ? (
        <span className="text-fg">Named</span>
      ) : (
        <span className="text-subtle">Not named</span>
      )}
      {answer.brandCited && (
        <span title="Your site was cited as a source" className="text-muted">
          <Link2 className="size-3.5" aria-label="Your site was cited" />
        </span>
      )}
    </motion.span>
  );
}

/* ------------------------------------------------------------ competitors */

function CompetitorBoard({ result, brand }: { result: ScanResultEvent; brand: string }) {
  const rows = [
    ...result.competitors.slice(0, 5).map((c) => ({ key: c.id, name: c.maskedName, score: c.score, mentions: c.mentions, you: false })),
    { key: "brand", name: brand, score: result.score, mentions: result.brandMentions, you: true },
  ].sort((a, b) => b.score - a.score);
  const max = Math.max(...rows.map((r) => r.score), 1);

  return (
    <div className="border-t border-line px-5 py-5 sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">Who AI recommended</h3>
        <p className="text-xs text-subtle">Competitor names unlock with a free account.</p>
      </div>
      <ol className="mt-3 grid gap-1">
        {rows.map((row, i) => (
          <motion.li
            key={row.key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 + i * 0.04 }}
            className={cn(
              "grid grid-cols-[1.5rem_minmax(0,10rem)_1fr_3rem_5.5rem] items-center gap-3 rounded-control px-2 py-2 text-[13px]",
              row.you && "bg-accent-soft",
            )}
          >
            <span className="font-mono text-subtle tabular">{i + 1}</span>
            {row.you ? (
              <span className="truncate font-medium text-fg">{row.name}</span>
            ) : (
              <span className="truncate text-muted blur-[4px] select-none" aria-label="Hidden competitor">
                {row.name}
              </span>
            )}
            <span className="h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <span className={cn("block h-full rounded-full", row.you ? "bg-accent" : "bg-muted/60")} style={{ width: `${(row.score / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono text-fg tabular">{row.score}</span>
            <span className="text-right text-xs text-subtle">
              {row.mentions} mention{row.mentions === 1 ? "" : "s"}
            </span>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------- helpers */

function buildBlips(state: ScanState): Blip[] {
  if (!state.start || state.answers.length === 0) return [];
  const positions = new Map<string, number[]>();
  for (const a of state.answers) {
    for (const r of a.ranking) {
      const list = positions.get(r.id) ?? [];
      list.push(r.position);
      positions.set(r.id, list);
    }
  }
  const masked = new Map(state.result?.competitors.map((c) => [c.id, c.maskedName]));
  const avg = (xs: number[] | undefined) => (xs && xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

  const blips: Blip[] = [...positions.keys()]
    .filter((id) => id !== "brand")
    .map((id) => ({ id, isBrand: false, avgPosition: avg(positions.get(id)), label: masked.get(id), masked: true }));
  blips.push({ id: "brand", isBrand: true, avgPosition: avg(positions.get("brand")), label: state.start.brand });
  return blips;
}
