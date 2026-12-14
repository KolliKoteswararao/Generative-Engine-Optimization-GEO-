import "server-only";
import { timingSafeEqual } from "node:crypto";
import { appUrl } from "@/lib/supabase/env";

/** Shared secret for cron and worker calls. Constant-time compare; missing secret rejects everything. */
export function hasCronSecret(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  const given = request.headers.get("x-cron-secret");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  const ok = a.length === b.length && timingSafeEqual(a, b);
  // The caller only sees a 404, so leave a trace for whoever is debugging a misconfigured cron.
  if (!ok) console.warn("[cron] rejected a call with the wrong x-cron-secret");
  return ok;
}

/** Ask the worker route to process the next batch of a run. Fire-and-forget; cron re-kicks anything stuck. */
export async function kickWorker(runId: string): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[scan] CRON_SECRET is not set; scans can't advance");
    return;
  }
  try {
    await fetch(`${appUrl()}/api/scans/${runId}/worker`, {
      method: "POST",
      headers: { "x-cron-secret": secret },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // The worker keeps running after we stop waiting; a real failure is caught by the stalled-run sweep.
  }
}
