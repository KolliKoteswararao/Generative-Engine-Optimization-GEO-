import { after, NextResponse } from "next/server";
import { z } from "zod";
import { processNextBatch } from "@/lib/geo/runner";
import { hasCronSecret, kickWorker } from "@/lib/geo/worker-auth";
import { hiddenRoute } from "@/lib/security/request";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Process one batch (one prompt × the run's engines), then queue the next one. */
export async function POST(request: Request, ctx: RouteContext<"/api/scans/[runId]/worker">) {
  if (!hasCronSecret(request)) return hiddenRoute();
  const { runId } = await ctx.params;
  if (!z.uuid().safeParse(runId).success) return NextResponse.json({ error: "Bad run id" }, { status: 400 });

  try {
    const outcome = await processNextBatch(runId);
    if (outcome === "processed") after(() => kickWorker(runId));
    return NextResponse.json({ outcome });
  } catch (err) {
    console.error(`[scan ${runId}] batch failed:`, err instanceof Error ? err.message : "unknown error");
    // Leave the run as is; the lease expires and the cron sweep retries it.
    return NextResponse.json({ error: "Batch failed" }, { status: 500 });
  }
}
