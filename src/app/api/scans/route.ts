import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createScanRun } from "@/lib/geo/runner";
import { kickWorker } from "@/lib/geo/worker-auth";
import { rateLimit } from "@/lib/rate-limit";
import { crossSiteError, isSameOrigin, readText } from "@/lib/security/request";
import { isAdminConfigured } from "@/lib/supabase/admin";
import { createClient, getUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

const Body = z.object({ brandId: z.uuid() });

function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return null;
  }
}

/** Start a manual scan for one of the signed-in user's brands. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return crossSiteError();
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in to run a scan." }, { status: 401 });
  if (!isAdminConfigured()) return NextResponse.json({ error: "Scanning isn’t configured on this server." }, { status: 503 });

  const limit = await rateLimit(`start-scan:${user.id}`, 20, 60 * 60 * 1000);
  if (!limit.ok) return NextResponse.json({ error: "Too many scan requests. Try again in a few minutes." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } });

  const parsed = Body.safeParse(parseJson(await readText(request, 2_000)));
  if (!parsed.success) return NextResponse.json({ error: "Choose a brand to scan." }, { status: 400 });

  // Ownership check through RLS: the user client only sees the user's own brands.
  const db = await createClient();
  const { data: brand } = (await db?.from("brands").select("id").eq("id", parsed.data.brandId).maybeSingle()) ?? { data: null };
  if (!brand) return NextResponse.json({ error: "That brand wasn’t found." }, { status: 404 });

  const result = await createScanRun(parsed.data.brandId, user.id, "manual");
  if (!result.ok) return NextResponse.json({ error: result.reason, upgrade: result.upgrade }, { status: result.status });

  after(() => kickWorker(result.runId));
  return NextResponse.json({ runId: result.runId }, { status: 202 });
}
