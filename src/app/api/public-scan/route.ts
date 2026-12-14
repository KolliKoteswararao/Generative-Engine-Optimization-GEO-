import { z } from "zod";
import { normalizeDomain } from "@/lib/geo/domain";
import { SCAN_COOKIE, SCAN_COOKIE_MAX_AGE, savePublicScan } from "@/lib/geo/public-scans";
import { availableEngines, engineMode } from "@/lib/geo/providers";
import { ACTIVE_ENGINES } from "@/lib/geo/types";
import { runQuickScan } from "@/lib/geo/quick-scan";
import { clientIp, hashKey, rateLimit } from "@/lib/rate-limit";
import { crossSiteError, isSameOrigin, readText } from "@/lib/security/request";

const Body = z.object({
  brand: z.string().trim().min(1, "Enter your brand name").max(80),
  website: z.string().trim().min(3, "Enter your website").max(200),
  keyword: z.string().trim().min(2, "Enter what you sell").max(80),
});

function jsonError(status: number, message: string, field?: string, headers?: HeadersInit) {
  return Response.json({ error: message, field }, { status, headers });
}

/** Live engines take 10-30 seconds per question. */
export const maxDuration = 300;

const HOUR = 60 * 60 * 1000;

/** Ceiling on free scans per day across all visitors, so a botnet can't run up the AI bill. */
const dailyCap = () => Number(process.env.PUBLIC_SCAN_DAILY_LIMIT) || 25;

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return crossSiteError();
  if (process.env.NODE_ENV === "production" && engineMode() === "mock") return jsonError(503, "Scans aren’t open yet. Check back soon.");
  if (!availableEngines(ACTIVE_ENGINES).length) return jsonError(503, "Scans aren’t open yet. Check back soon.");
  const text = await readText(req, 4_000);
  if (text === null) return jsonError(413, "That request is too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return jsonError(400, "The request body must be JSON.");
  }

  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonError(422, issue?.message ?? "Check the form and try again.", issue?.path[0]?.toString());
  }

  const domain = normalizeDomain(parsed.data.website);
  if (!domain) return jsonError(422, "Enter a website like acme.com", "website");

  const ipHash = hashKey(clientIp(req.headers));
  const limit = await rateLimit(`scan:${ipHash}`, 10, HOUR);
  if (!limit.ok) {
    const { retryAfterSec } = limit;
    return jsonError(
      429,
      `You've run the free scan several times this hour. Try again in ${Math.ceil(retryAfterSec / 60)} minutes, or create an account to track prompts weekly.`,
      undefined,
      { "Retry-After": String(retryAfterSec) },
    );
  }

  const daily = await rateLimit("scan:all", dailyCap(), 24 * HOUR);
  if (!daily.ok) return jsonError(429, "Free scans are full for today. Try again tomorrow, or create an account.", undefined, { "Retry-After": String(daily.retryAfterSec) });

  const scanId = crypto.randomUUID();
  const input = { brand: parsed.data.brand, domain, keyword: parsed.data.keyword };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runQuickScan(input, {
          signal: req.signal,
          scanId,
          onComplete: (record) => savePublicScan({ ipHash, brand: input.brand, website: domain, keyword: input.keyword }, record),
        })) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      } catch (err) {
        if (!req.signal.aborted) {
          console.error("public-scan failed", err instanceof Error ? err.message : err);
          controller.enqueue(encoder.encode(`${JSON.stringify({ type: "error", message: "The scan stopped before finishing. Run it again." })}\n`));
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      // Lets onboarding claim this scan after sign-up. httpOnly: the page never needs to read it.
      "Set-Cookie": `${SCAN_COOKIE}=${scanId}; Path=/; Max-Age=${SCAN_COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    },
  });
}
