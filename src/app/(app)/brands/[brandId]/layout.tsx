import { notFound } from "next/navigation";
import { RefreshWhileRunning } from "@/components/dashboard/refresh-while-running";
import { RunScanButton } from "@/components/dashboard/run-scan-button";
import { ScanProgress } from "@/components/dashboard/scan-progress";
import { getBrandHeader, getBrandState, getWorkspace } from "@/lib/data/repo";
import { relativeTime } from "@/lib/format";

export default async function BrandLayout({ children, params }: LayoutProps<"/brands/[brandId]">) {
  const { brandId } = await params;
  const state = await getBrandState(brandId);
  if (!state) notFound();
  const { brand } = state;
  const header = state.hasResults ? await getBrandHeader(brandId) : null;
  const ws = await getWorkspace();
  const scanRunning = Boolean(state.activeRun && state.activeRun.status !== "failed");
  const schedule = state.isDemo ? "Scans run every Monday." : ws.plan === "free" ? "Weekly scans start on Pro." : "Scans run every week.";

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-6 pb-16 sm:px-8 sm:pt-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-medium tracking-[-0.03em]">{brand.name}</h1>
          <p className="mt-1 text-sm text-subtle">
            {brand.domain}, tracking “{brand.keywords[0] ?? brand.industry}”
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {header && (
            <p className="text-[13px] text-subtle">
              Last scan{" "}
              <time dateTime={header.latestRun.completedAt} className="text-muted">
                {relativeTime(header.latestRun.completedAt)}
              </time>
              {scanRunning ? ". A new scan is running." : `. ${schedule}`}
            </p>
          )}
          {header && !state.isDemo && !state.activeRun && <RunScanButton brandId={brandId} size="sm" />}
        </div>
      </header>
      {scanRunning && state.hasResults && <RefreshWhileRunning />}
      <div className="mt-6">{state.hasResults ? children : <ScanProgress brandId={brandId} run={state.activeRun} />}</div>
    </div>
  );
}
