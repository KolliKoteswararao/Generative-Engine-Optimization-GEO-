import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

/**
 * Two layers: an in-memory window that stops bursts cheaply, then a counter in
 * Postgres (hit_rate_limit) that holds across server instances. Without
 * Supabase, or if it can't answer, the in-memory layer still applies.
 */
const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000;

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

/** Salted, so stored keys can't be turned back into IPs or emails. */
export function hashKey(value: string): string {
  return createHash("sha256").update(`${value}:${process.env.IP_HASH_SALT ?? "dev"}`).digest("hex");
}

/**
 * Visitors can put anything in X-Forwarded-For. Vercel overwrites it; elsewhere
 * only the last entry, added by our own proxy, can be trusted.
 */
export function clientIp(headers: Headers): string {
  const vercel = process.env.VERCEL ? headers.get("x-vercel-forwarded-for") : null;
  return vercel?.split(",")[0]?.trim() || headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
}

export function memoryLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - (recent[0] ?? now))) / 1000) };
  recent.push(now);
  hits.delete(key); // re-insert last, so the oldest keys are dropped first
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value!);
  return { ok: true, retryAfterSec: 0 };
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const local = memoryLimit(key, limit, windowMs);
  if (!local.ok || !isAdminConfigured()) return local;
  const { data, error } = await createAdminClient().rpc("hit_rate_limit", { p_key: key, p_limit: limit, p_window_seconds: Math.ceil(windowMs / 1000) });
  if (error || typeof data !== "number") {
    console.error("[rate-limit] database check failed:", error?.message ?? "unexpected reply");
    return local;
  }
  return { ok: data === 0, retryAfterSec: data };
}
