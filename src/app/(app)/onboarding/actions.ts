"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { can, limitsFor } from "@/lib/billing/entitlements";
import { normalizeDomain } from "@/lib/geo/domain";
import { markScanClaimed, SCAN_COOKIE } from "@/lib/geo/public-scans";
import { createScanRun } from "@/lib/geo/runner";
import { kickWorker } from "@/lib/geo/worker-auth";
import { rateLimit } from "@/lib/rate-limit";
import { ProfileRow } from "@/lib/data/rows";
import { isAdminConfigured } from "@/lib/supabase/admin";
import { createClient, getUser } from "@/lib/supabase/server";

export type OnboardingState = { status: "idle" } | { status: "error"; message: string; field?: "name" | "website" | "keyword" | "competitors" | "prompts" };

const lines = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

const Input = z.object({
  name: z.string().trim().min(1, "Enter your brand name").max(120),
  website: z.string().trim().min(3, "Enter your website").max(200),
  keyword: z.string().trim().min(2, "Enter what you sell").max(80),
  scanId: z.uuid().optional(),
});

/** "Acme, acme.com" or just "Acme". */
function parseCompetitor(line: string): { name: string; domain: string | null } | null {
  const [rawName = "", rawDomain] = line.split(/\s*[,|]\s*/);
  const name = rawName.trim().slice(0, 120);
  if (!name) return null;
  return { name, domain: rawDomain ? normalizeDomain(rawDomain) : null };
}

export async function createBrand(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const user = await getUser();
  if (!user) redirect("/login?next=/onboarding");
  const db = await createClient();
  if (!db || !isAdminConfigured()) return { status: "error", message: "Brand tracking isn’t configured on this server yet." };

  if (!(await rateLimit(`create-brand:${user.id}`, 20, 60 * 60 * 1000)).ok) return { status: "error", message: "Too many attempts. Try again in an hour." };

  const parsed = Input.safeParse({
    name: formData.get("name"),
    website: formData.get("website"),
    keyword: formData.get("keyword"),
    scanId: formData.get("scanId") || undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { status: "error", message: issue?.message ?? "Check the form.", field: issue?.path[0] as "name" | "website" | "keyword" };
  }
  const domain = normalizeDomain(parsed.data.website);
  if (!domain) return { status: "error", message: "Enter a website like acme.com", field: "website" };

  const competitors = [...new Map(lines(formData.get("competitors")).map(parseCompetitor).filter((c) => c !== null).map((c) => [c.name.toLowerCase(), c])).values()];
  const prompts = [...new Set(lines(formData.get("prompts")))];
  if (!prompts.length) return { status: "error", message: "Add at least one question to track.", field: "prompts" };
  const shortPrompt = prompts.find((p) => p.length < 8 || p.length > 500);
  if (shortPrompt) return { status: "error", message: "Each question needs 8 to 500 characters.", field: "prompts" };

  const [{ data: profile }, { count: brandCount }, { count: promptCount }] = await Promise.all([
    db.from("profiles").select("id, email, full_name, plan, preferred_currency").eq("id", user.id).maybeSingle(),
    db.from("brands").select("id", { count: "exact", head: true }),
    db.from("prompts").select("id", { count: "exact", head: true }).eq("is_active", true),
  ]);
  const plan = ProfileRow.safeParse(profile).data?.plan ?? "free";
  const limits = limitsFor(plan);
  for (const verdict of [
    can(plan, { type: "add_brand", brands: brandCount ?? 0 }),
    can(plan, { type: "add_prompts", prompts: promptCount ?? 0, adding: prompts.length }),
    can(plan, { type: "add_competitors", competitors: 0, adding: competitors.length }),
  ]) {
    if (!verdict.ok) return { status: "error", message: `${verdict.reason}${verdict.upgrade ? " Upgrade on the billing page, or track fewer." : ""}` };
  }

  const { data: brand, error: brandError } = await db
    .from("brands")
    .insert({ owner_id: user.id, name: parsed.data.name, domain, industry: parsed.data.keyword, keywords: [parsed.data.keyword] })
    .select("id")
    .single();
  if (brandError || !brand) {
    if (brandError?.code === "23505") return { status: "error", message: "You already track this website.", field: "website" };
    if (brandError?.message.includes("plan_limit")) return { status: "error", message: `Your plan tracks up to ${limits.brands} brand${limits.brands === 1 ? "" : "s"}.` };
    return { status: "error", message: "The brand couldn’t be saved. Try again." };
  }
  const brandId = String(brand.id);

  const [compRes, promptRes] = await Promise.all([
    competitors.length ? db.from("competitors").insert(competitors.map((c) => ({ brand_id: brandId, owner_id: user.id, name: c.name, domain: c.domain }))) : { error: null },
    db.from("prompts").insert(prompts.map((text) => ({ brand_id: brandId, owner_id: user.id, text }))),
  ]);
  if (compRes.error || promptRes.error) {
    await db.from("brands").delete().eq("id", brandId); // don't leave a half-made brand behind
    return { status: "error", message: "Your competitors or questions couldn’t be saved. Try again." };
  }

  if (parsed.data.scanId) {
    await markScanClaimed(parsed.data.scanId, user.id, brandId);
    (await cookies()).delete(SCAN_COOKIE);
  }
  await db.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", user.id);

  const run = await createScanRun(brandId, user.id, "onboarding");
  if (run.ok) after(() => kickWorker(run.runId));
  redirect(`/brands/${brandId}`);
}
