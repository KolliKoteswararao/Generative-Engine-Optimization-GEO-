import { z } from "zod";
import { ENGINES } from "@/lib/geo/types";
import type { Fix, FixPayload } from "./types";

/**
 * Row parsers for Supabase reads. There are no generated types yet, so every
 * row is validated here before it reaches the app (CLAUDE.md: zod at every boundary).
 */

const num = z.union([z.number(), z.string()]).transform((v) => Number(v));
const engine = z.enum(ENGINES);
const sourceType = z.enum(["owned", "competitor", "review_site", "directory", "forum", "media", "wiki", "social", "other"]);

export const BrandRow = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  industry: z.string(),
  keywords: z.array(z.string()).nullable().transform((v) => v ?? []),
  description: z.string().nullable().transform((v) => v ?? ""),
  aliases: z.array(z.string()).nullable().transform((v) => v ?? []),
  last_scan_at: z.string().nullable().optional(),
});

export const CompetitorRow = z.object({
  id: z.string(),
  brand_id: z.string(),
  name: z.string(),
  domain: z.string().nullable().transform((v) => v ?? ""),
});

export const PromptRow = z.object({
  id: z.string(),
  brand_id: z.string(),
  text: z.string(),
  intent: z.enum(["discovery", "best_of", "comparison", "alternatives", "how_to", "local"]),
});

/** What the runner writes into scan_runs.score_breakdown. */
export const RunBreakdown = z.object({
  mention: z.number().default(0),
  position: z.number().default(0),
  citation: z.number().default(0),
  sentiment: z.number().default(0),
  by_engine: z.record(z.string(), z.number()).default({}),
  competitors: z.record(z.string(), z.number()).default({}),
  competitor_mentions: z.record(z.string(), z.number()).default({}),
  brand_mentions: z.number().default(0),
});

export const ScanRunRow = z.object({
  id: z.string(),
  brand_id: z.string(),
  status: z.enum(["queued", "running", "completed", "partial", "failed"]),
  trigger: z.enum(["onboarding", "manual", "scheduled"]),
  engines: z.array(engine),
  is_mock: z.boolean(),
  results_total: z.number(),
  results_done: z.number(),
  visibility_score: num.nullable(),
  share_of_voice: num.nullable(),
  score_breakdown: RunBreakdown,
  error: z.string().nullable(),
  completed_at: z.string().nullable(),
  created_at: z.string(),
});

export const RankedRow = z.object({
  name: z.string(),
  position: z.number(),
  is_brand: z.boolean(),
  competitor_id: z.string().nullable(),
});

export const CitationRow = z.object({
  prompt_result_id: z.string(),
  url: z.string(),
  domain: z.string(),
  title: z.string().nullable(),
  source_type: sourceType,
  mentions_brand: z.boolean(),
  competitor_id: z.string().nullable(),
});

export const ResultRow = z.object({
  id: z.string(),
  scan_run_id: z.string(),
  prompt_id: z.string().nullable(),
  engine,
  model: z.string(),
  answer_text: z.string().nullable(),
  brand_mentioned: z.boolean(),
  brand_position: z.number().nullable(),
  brand_cited: z.boolean(),
  sentiment: num.nullable(),
  result_score: num.nullable(),
  competitors_mentioned: z.array(RankedRow).catch([]),
  error: z.string().nullable(),
});

const CitationTarget = z.object({
  domain: z.string(),
  url: z.string(),
  sourceType,
  reason: z.string(),
  action: z.string(),
});

export const FixPayloadSchema: z.ZodType<FixPayload> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("code"), language: z.enum(["html", "markdown", "text"]), filename: z.string(), content: z.string() }),
  z.object({ kind: z.literal("target"), target: CitationTarget }),
  z.object({ kind: z.literal("brief"), outline: z.array(z.string()) }),
]);

export const FixRow = z.object({
  id: z.string(),
  brand_id: z.string(),
  type: z.enum(["json_ld", "llms_txt", "citation_target", "content_gap", "faq", "entity_consistency"]),
  title: z.string(),
  description: z.string(),
  payload: FixPayloadSchema,
  impact: z.number().int().min(1).max(5),
  effort: z.enum(["low", "medium", "high"]),
  projected_lift: num,
  status: z.enum(["open", "fixed", "dismissed"]),
  dedupe_key: z.string(),
});

export function fixFromRow(row: z.infer<typeof FixRow>): Fix {
  return {
    id: row.id,
    brandId: row.brand_id,
    type: row.type,
    title: row.title,
    description: row.description,
    payload: row.payload,
    impact: row.impact as Fix["impact"],
    effort: row.effort,
    projectedLift: row.projected_lift,
    dedupeKey: row.dedupe_key,
  };
}

export const ProfileRow = z.object({
  id: z.string(),
  email: z.string(),
  full_name: z.string().nullable(),
  plan: z.enum(["free", "pro", "agency"]),
  preferred_currency: z.enum(["INR", "USD"]),
});

/** Parse a list, dropping (and reporting) rows that don't match, instead of failing the page. */
export function parseRows<T extends z.ZodType>(schema: T, rows: unknown[] | null, label: string): z.infer<T>[] {
  const out: z.infer<T>[] = [];
  let bad = 0;
  for (const row of rows ?? []) {
    const r = schema.safeParse(row);
    if (r.success) out.push(r.data);
    else bad++;
  }
  if (bad) console.error(`[rows] dropped ${bad} malformed ${label} row(s)`);
  return out;
}
