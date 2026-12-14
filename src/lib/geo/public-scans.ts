import "server-only";
import { z } from "zod";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { QuickScanRecord } from "./quick-scan";

/** Free scans persisted for sign-up. Service role only: the table has RLS on and no policies. */

export const SCAN_COOKIE = "geo_scan";
export const SCAN_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

export async function savePublicScan(input: { ipHash: string; brand: string; website: string; keyword: string }, record: QuickScanRecord): Promise<void> {
  if (!isAdminConfigured()) return;
  const { error } = await createAdminClient()
    .from("public_scans")
    .insert({
      id: record.scanId,
      ip_hash: input.ipHash,
      brand_name: input.brand,
      website: input.website,
      keyword: input.keyword,
      status: "completed",
      is_mock: record.isMock,
      score: record.score,
      result: { prompts: record.prompts, competitors: record.competitors },
    });
  if (error) console.error("[public-scan] save failed:", error.message);
}

const SavedResult = z.object({
  prompts: z.array(z.string()).catch([]),
  competitors: z.array(z.object({ name: z.string(), domain: z.string().nullable() })).catch([]),
});

export interface ClaimableScan {
  id: string;
  brand: string;
  website: string;
  keyword: string;
  prompts: string[];
  competitors: { name: string; domain: string | null }[];
}

/** An unclaimed free scan, or one already claimed by this user (so a reload still prefills). */
export async function findClaimableScan(scanId: string | undefined, userId: string): Promise<ClaimableScan | null> {
  if (!scanId || !z.uuid().safeParse(scanId).success || !isAdminConfigured()) return null;
  const { data } = await createAdminClient()
    .from("public_scans")
    .select("id, brand_name, website, keyword, result, claimed_by, claimed_brand_id")
    .eq("id", scanId)
    .maybeSingle();
  if (!data || (data.claimed_by && data.claimed_by !== userId) || data.claimed_brand_id) return null;
  const result = SavedResult.parse(data.result ?? {});
  return { id: data.id, brand: data.brand_name, website: data.website, keyword: data.keyword, prompts: result.prompts, competitors: result.competitors };
}

export async function markScanClaimed(scanId: string, userId: string, brandId: string): Promise<void> {
  if (!isAdminConfigured()) return;
  await createAdminClient().from("public_scans").update({ claimed_by: userId, claimed_brand_id: brandId }).eq("id", scanId).is("claimed_brand_id", null);
}
