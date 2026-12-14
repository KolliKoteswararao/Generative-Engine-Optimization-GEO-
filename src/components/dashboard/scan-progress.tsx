"use client";

import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { RunScanButton } from "./run-scan-button";

interface ScanProgressProps {
  brandId: string;
  run: { status: "queued" | "running" | "failed"; done: number; total: number; error: string | null } | null;
}

/** Shown until a brand's first scan finishes. Refreshes itself while the scan runs. */
export function ScanProgress({ brandId, run }: ScanProgressProps) {
  const router = useRouter();
  const active = run && run.status !== "failed";

  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(t);
  }, [active, router]);

  const pct = run && run.total ? Math.round((run.done / run.total) * 100) : 0;

  return (
    <section aria-labelledby="scan-progress-title" className="mx-auto mt-10 max-w-[520px] rounded-panel border border-line bg-surface-1 p-6">
      {run?.status === "failed" ? (
        <>
          <h2 id="scan-progress-title" className="text-base font-medium">The first scan didn’t finish</h2>
          <p className="mt-2 text-sm text-muted">
            {run.error ?? "Some engines didn’t answer."} Your prompts and competitors are saved, so you can run it again.
          </p>
          <div className="mt-5">
            <RunScanButton brandId={brandId} label="Run scan again" />
          </div>
        </>
      ) : run ? (
        <>
          <h2 id="scan-progress-title" className="text-base font-medium">Asking the AI engines about your brand</h2>
          <p className="mt-2 text-sm text-muted">
            Each tracked prompt goes to every engine on your plan. This usually takes a minute or two. You can leave this page; the scan keeps running.
          </p>
          <div className="mt-5 flex items-center justify-between text-[13px]">
            <span className="text-muted">{run.status === "queued" ? "Starting" : "Answers in"}</span>
            <span className="font-mono text-fg tabular">
              {run.done}/{run.total}
            </span>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-label="Scan progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <motion.div className="h-full origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: Math.max(0.03, pct / 100) }} transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }} />
          </div>
        </>
      ) : (
        <>
          <h2 id="scan-progress-title" className="text-base font-medium">No scans yet</h2>
          <p className="mt-2 text-sm text-muted">Run the first scan to see how often the AI engines recommend you.</p>
          <div className="mt-5">
            <RunScanButton brandId={brandId} label="Run first scan" />
          </div>
        </>
      )}
    </section>
  );
}
