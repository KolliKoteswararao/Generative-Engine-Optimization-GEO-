import { after, NextResponse } from "next/server";
import { createScanRun, findStalledRuns } from "@/lib/geo/runner";
import { hasCronSecret, kickWorker } from "@/lib/geo/worker-auth";
import { hiddenRoute } from "@/lib/security/request";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Called daily by pg_cron. Queues a scan for every paid brand whose
 * scan_weekday is today and that wasn't scanned in the last 6 days, then
 * re-kicks runs whose worker died.
 */
export async function POST(request: Request) {
  if (!hasCronSecret(request)) return hiddenRoute();
  const db = createAdminClient();
  const weekday = new Date().getUTCDay();
  const sixDaysAgo = new Date(Date.now() - 6 * 86_400_000).toISOString();

  const { data: brands, error } = await db
    .from("brands")
    .select("id, owner_id, last_scan_at, profiles!inner(plan)")
    .eq("scan_weekday", weekday)
    .in("profiles.plan", ["pro", "agency"])
    .or(`last_scan_at.is.null,last_scan_at.lt.${sixDaysAgo}`)
    .limit(500);
  if (error) {
    console.error("[cron] brand query failed:", error.message);
    return NextResponse.json({ error: "Query failed" }, { status: 500 });
  }

  const queued: string[] = [];
  const skipped: { brandId: string; reason: string }[] = [];
  for (const b of brands ?? []) {
    const res = await createScanRun(String(b.id), String(b.owner_id), "scheduled", db);
    if (res.ok) queued.push(res.runId);
    else skipped.push({ brandId: String(b.id), reason: res.reason });
  }
  const stalled = await findStalledRuns(db);
  const toKick = [...new Set([...queued, ...stalled])];
  after(() => Promise.all(toKick.map(kickWorker)));

  return NextResponse.json({ queued: queued.length, restarted: stalled.length, skipped: skipped.length });
}
