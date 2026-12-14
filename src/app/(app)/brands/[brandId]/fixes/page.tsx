import { FixBoard } from "@/components/dashboard/fix-board";
import { can } from "@/lib/billing/entitlements";
import { getBrandHeader, getFixes, getFixStatuses, getWorkspace } from "@/lib/data/repo";

export default async function FixesPage({ params }: PageProps<"/brands/[brandId]/fixes">) {
  const { brandId } = await params;
  const [header, allFixes, savedStatuses, ws] = await Promise.all([getBrandHeader(brandId), getFixes(brandId), getFixStatuses(brandId), getWorkspace()]);
  // Free plan: titles and impact only. Strip payloads here so they never reach the browser.
  const locked = !ws.isDemo && !can(ws.plan, { type: "full_fixes" }).ok;
  const fixes = locked ? allFixes.map((f) => ({ ...f, payload: { kind: "brief" as const, outline: [] } })) : allFixes;
  if (!header) return null; // no completed scan yet: the layout shows scan progress

  return (
    <div>
      <div className="mb-5 max-w-[62ch]">
        <h2 className="text-lg font-medium tracking-[-0.02em]">Fixes from your latest scan</h2>
        <p className="mt-1 text-sm text-muted">Ordered by expected lift for the effort. Open one to copy the code or the task, then mark it as fixed.</p>
      </div>
      <FixBoard brandId={brandId} fixes={fixes} score={header.latestRun.score} savedStatuses={savedStatuses} locked={locked} />
    </div>
  );
}
