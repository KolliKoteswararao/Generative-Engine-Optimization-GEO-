"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { ScoreRing } from "./score-ring";

const JSON_LD = `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Lumora",
  "url": "https://lumora.io",
  "logo": "https://lumora.io/logo.png",
  "description": "CRM for small agencies and client-services teams.",
  "sameAs": [
    "https://www.g2.com/products/lumora",
    "https://www.linkedin.com/company/lumora"
  ]
}
</script>`;

const LLMS_TXT = `# Lumora

> CRM for small agencies and client-services teams.
> Setup in under an hour. Plans from $12 per seat.

## Product
- [Features](https://lumora.io/features): pipelines, client portals, reporting
- [Pricing](https://lumora.io/pricing): per-seat plans, free 14-day trial

## Comparisons
- [Lumora vs Northwind](https://lumora.io/compare/northwind)
- [Lumora vs Pipewell](https://lumora.io/compare/pipewell)`;

const TARGETS = `g2.com/categories/crm/agencies
  Cited in 5 of 12 answers. Lumora isn't listed.
  Action: claim your profile and request 10 reviews.

reddit.com/r/agency, "Which CRM do you use?"
  Cited in 3 of 12 answers. Two competitors named.
  Action: answer the thread from a founder account.

techradar.com/best/crm-for-small-business
  Cited in 2 of 12 answers.
  Action: pitch the editor with your agency use case.`;

const TABS = [
  { id: "schema", label: "Organization schema", file: "index.html", code: JSON_LD },
  { id: "llms", label: "llms.txt", file: "/llms.txt", code: LLMS_TXT },
  { id: "targets", label: "Citation targets", file: "targets", code: TARGETS },
] as const;

const FIXES = [
  { id: "schema", title: "Add Organization schema to your homepage", lift: 6 },
  { id: "llms", title: "Publish an llms.txt file", lift: 4 },
  { id: "g2", title: "Get listed in G2’s CRM for agencies category", lift: 8 },
  { id: "compare", title: "Publish a “Lumora vs Northwind” page", lift: 5 },
];

const BASE_SCORE = 38;

export function FixPreview() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("schema");
  const [done, setDone] = useState<Set<string>>(() => new Set(["schema"]));
  const [copied, setCopied] = useState(false);
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];
  const projected = BASE_SCORE + FIXES.filter((f) => done.has(f.id)).reduce((a, f) => a + f.lift, 0);

  async function copy() {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  function toggle(id: string) {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section id="fixes" aria-labelledby="fixes-title" className="scroll-mt-16 border-t border-line">
      <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <div className="max-w-[40rem]">
          <h2 id="fixes-title" className="text-[32px] leading-[1.1] font-medium tracking-[-0.03em] text-balance">
            Fixes you can paste today
          </h2>
          <p className="mt-4 text-muted">
            Each gap in your scan becomes a specific change: schema for your site, an llms.txt file, and the exact pages the
            engines cite that don’t mention you yet. Tick a fix and the projected score updates.
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {/* Code panel */}
          <div className="overflow-hidden rounded-panel border border-line bg-surface-1">
            <div className="flex items-center justify-between gap-3 border-b border-line pr-3">
              <div role="tablist" aria-label="Fix type" className="flex relative overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    id={`tab-${t.id}`}
                    aria-selected={tab === t.id}
                    aria-controls="fix-code"
                    onClick={() => setTab(t.id)}
                    className={cn(
                      "relative h-11 shrink-0 px-4 text-[13px] transition-colors duration-100",
                      tab === t.id ? "text-fg" : "text-subtle hover:text-muted",
                    )}
                  >
                    {t.label}
                    {tab === t.id && (
                      <motion.span layoutId="fix-tab" className="absolute inset-x-3 -bottom-px h-px bg-accent" transition={{ duration: 0.18 }} />
                    )}
                  </button>
                ))}
              </div>
              <button
                onClick={copy}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-line px-2.5 text-xs text-muted transition-colors hover:border-line-strong hover:text-fg"
              >
                {copied ? <Check className="size-3.5 text-positive" /> : <Copy className="size-3.5" />}
                <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <div id="fix-code" role="tabpanel" aria-labelledby={`tab-${tab}`} className="relative">
              <p className="px-5 pt-4 font-mono text-[11px] text-subtle">{active.file}</p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.pre
                  key={active.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                  className="h-[340px] overflow-auto px-5 pt-2 pb-5 font-mono text-[12.5px] leading-[1.7] text-muted"
                >
                  <code>{active.code}</code>
                </motion.pre>
              </AnimatePresence>
            </div>
          </div>

          {/* Checklist + projected score */}
          <div className="rounded-panel border border-line bg-surface-1 p-6">
            <div className="flex items-center gap-5">
              <ScoreRing score={BASE_SCORE} projected={projected} size={112} stroke={7} label="Current" />
              <div>
                <p className="text-sm text-muted">Projected after fixes</p>
                <p className="mt-1 font-mono text-3xl font-medium tracking-[-0.03em] text-fg tabular">
                  <motion.span key={projected} initial={{ opacity: 0.4, y: -4 }} animate={{ opacity: 1, y: 0 }} className="inline-block">
                    {projected}
                  </motion.span>
                  <span className="ml-2 text-base text-positive">+{projected - BASE_SCORE}</span>
                </p>
              </div>
            </div>
            <ul className="mt-6 grid gap-1">
              {FIXES.map((fix) => {
                const checked = done.has(fix.id);
                return (
                  <li key={fix.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-control px-2 py-2.5 transition-colors hover:bg-surface-2">
                      <input type="checkbox" checked={checked} onChange={() => toggle(fix.id)} className="peer sr-only" />
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors duration-100 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
                          checked ? "border-accent bg-accent text-accent-ink" : "border-line-strong",
                        )}
                      >
                        {checked && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className={cn("flex-1 text-sm", checked ? "text-muted line-through decoration-subtle" : "text-fg")}>{fix.title}</span>
                      <span className="font-mono text-xs text-subtle tabular">+{fix.lift}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-xs text-subtle">Lifts are estimates. The next weekly scan measures the real change.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
