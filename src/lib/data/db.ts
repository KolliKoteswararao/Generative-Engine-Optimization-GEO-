import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { latestPerWeek } from "@/lib/geo/analysis";
import { ENGINES, type Engine } from "@/lib/geo/types";
import type { BrandWorld } from "./demo";
import { BrandRow, CitationRow, CompetitorRow, FixRow, fixFromRow, parseRows, PromptRow, ResultRow, ScanRunRow } from "./rows";
import type { Brand, Competitor, Fix, FixStatus, ScanRun, StoredCitation, StoredResult, TrackedPrompt } from "./types";

/**
 * Supabase reads shared by the dashboard (user client, RLS) and the scan
 * runner (service role). Both get the same BrandWorld the demo produces.
 */

type Result<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

const PAGE = 1000; // PostgREST's default max rows per request

export async function fetchAll<T>(build: (from: number, to: number) => Result<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export const BRAND_COLS = "id, name, domain, industry, keywords, description, aliases, last_scan_at";
const RUN_COLS =
  "id, brand_id, status, trigger, engines, is_mock, results_total, results_done, visibility_score, share_of_voice, score_breakdown, error, completed_at, created_at";
const RESULT_COLS =
  "id, scan_run_id, prompt_id, engine, model, answer_text, brand_mentioned, brand_position, brand_cited, sentiment, result_score, competitors_mentioned, error";

export function brandFromRow(r: ReturnType<typeof BrandRow.parse>): Brand {
  return { id: r.id, name: r.name, domain: r.domain, industry: r.industry, keywords: r.keywords, description: r.description, aliases: r.aliases };
}

export function runFromRow(r: ReturnType<typeof ScanRunRow.parse>): ScanRun {
  const b = r.score_breakdown;
  const byEngine = Object.fromEntries(ENGINES.map((e) => [e, b.by_engine[e] ?? 0])) as Record<Engine, number>;
  return {
    id: r.id,
    brandId: r.brand_id,
    completedAt: r.completed_at ?? r.created_at,
    score: Math.round(r.visibility_score ?? 0),
    shareOfVoice: Math.round(r.share_of_voice ?? 0),
    breakdown: { mention: b.mention, position: b.position, citation: b.citation, sentiment: b.sentiment },
    byEngine,
    competitorScores: b.competitors,
    competitorMentions: b.competitor_mentions,
    brandMentions: b.brand_mentions,
    resultsTotal: r.results_done,
    engines: r.engines,
    isMock: r.is_mock,
  };
}

export interface ActiveRun {
  id: string;
  status: "queued" | "running" | "failed";
  done: number;
  total: number;
  error: string | null;
}

export interface DbWorld extends BrandWorld {
  /** A scan in progress (or the last one, if it failed), for the progress view. */
  activeRun: ActiveRun | null;
}

/** Load a brand and its last `weeks` completed runs. Returns null when the brand isn't visible to this client. */
export async function loadWorld(db: SupabaseClient, brandId: string, weeks = 8): Promise<DbWorld | null> {
  const { data: brandData, error } = await db.from("brands").select(BRAND_COLS).eq("id", brandId).maybeSingle();
  if (error) throw new Error(error.message);
  const brandRow = BrandRow.safeParse(brandData);
  if (!brandRow.success) return null;
  const brand = brandFromRow(brandRow.data);

  const [comps, prompts, doneRuns, openRuns] = await Promise.all([
    db.from("competitors").select("id, brand_id, name, domain").eq("brand_id", brandId).order("created_at"),
    db.from("prompts").select("id, brand_id, text, intent").eq("brand_id", brandId).eq("is_active", true).order("created_at"),
    db
      .from("scan_runs")
      .select(RUN_COLS)
      .eq("brand_id", brandId)
      .in("status", ["completed", "partial"])
      .order("completed_at", { ascending: false })
      .limit(weeks * 8), // room for extra manual scans; collapsed to one per week below
    db.from("scan_runs").select(RUN_COLS).eq("brand_id", brandId).in("status", ["queued", "running", "failed"]).order("created_at", { ascending: false }).limit(1),
  ]);
  for (const r of [comps, prompts, doneRuns, openRuns]) if (r.error) throw new Error(r.error.message);

  const competitors: Competitor[] = parseRows(CompetitorRow, comps.data, "competitor").map((c) => ({ id: c.id, brandId: c.brand_id, name: c.name, domain: c.domain }));
  const trackedPrompts: TrackedPrompt[] = parseRows(PromptRow, prompts.data, "prompt").map((p) => ({ id: p.id, brandId: p.brand_id, text: p.text, intent: p.intent }));
  const runRows = latestPerWeek(parseRows(ScanRunRow, doneRuns.data, "scan_run"), (r) => r.completed_at, weeks).reverse(); // oldest first
  const runs = runRows.map(runFromRow);

  // The most recent open run counts only if it's newer than the last completed one.
  const open = parseRows(ScanRunRow, openRuns.data, "scan_run")[0];
  const lastDoneAt = runRows.at(-1)?.created_at ?? "";
  const activeRun: ActiveRun | null =
    open && open.created_at > lastDoneAt
      ? { id: open.id, status: open.status as ActiveRun["status"], done: open.results_done, total: open.results_total, error: open.error }
      : null;

  const results = runs.length ? await loadResults(db, runs.map((r) => r.id)) : new Map<string, StoredResult[]>();

  return { brand, competitors, prompts: trackedPrompts, runs, results, activeRun };
}

/** Results (with citations) for the given runs, keyed by run id. Failed engine calls are skipped. */
export async function loadResults(db: SupabaseClient, runIds: string[]): Promise<Map<string, StoredResult[]>> {
  const results = new Map<string, StoredResult[]>();
  if (!runIds.length) return results;
  const [resultRows, citationRows] = await Promise.all([
    fetchAll((from, to) => db.from("prompt_results").select(RESULT_COLS).in("scan_run_id", runIds).order("id").range(from, to)),
    fetchAll((from, to) =>
      db
        .from("citations")
        .select("prompt_result_id, url, domain, title, source_type, mentions_brand, competitor_id")
        .in("scan_run_id", runIds)
        .order("id")
        .range(from, to),
    ),
  ]);

  const citesByResult = new Map<string, StoredCitation[]>();
  for (const c of parseRows(CitationRow, citationRows, "citation")) {
    const list = citesByResult.get(c.prompt_result_id) ?? [];
    list.push({ url: c.url, domain: c.domain, title: c.title ?? undefined, sourceType: c.source_type, mentionsBrand: c.mentions_brand, competitorId: c.competitor_id });
    citesByResult.set(c.prompt_result_id, list);
  }

  for (const r of parseRows(ResultRow, resultRows, "prompt_result")) {
    if (!r.prompt_id || r.error) continue; // deleted prompt, or an engine call that failed
    const list = results.get(r.scan_run_id) ?? [];
    list.push({
      id: r.id,
      runId: r.scan_run_id,
      promptId: r.prompt_id,
      engine: r.engine,
      model: r.model,
      answerText: r.answer_text ?? "",
      brandMentioned: r.brand_mentioned,
      brandPosition: r.brand_position,
      brandCited: r.brand_cited,
      sentiment: r.sentiment ?? 0,
      resultScore: r.result_score ?? 0,
      ranking: r.competitors_mentioned.map((e) => ({ name: e.name, position: e.position, isBrand: e.is_brand, competitorId: e.competitor_id })),
      citations: citesByResult.get(r.id) ?? [],
    });
    results.set(r.scan_run_id, list);
  }
  return results;
}

export async function loadFixes(db: SupabaseClient, brandId: string): Promise<{ fixes: Fix[]; statuses: Record<string, Exclude<FixStatus, "open">> }> {
  // Payloads come from a function that checks the plan: on Free it returns nothing, and the code never leaves the database.
  const [list, unlocked] = await Promise.all([
    db.from("fixes").select("id, brand_id, type, title, description, impact, effort, projected_lift, status, dedupe_key").eq("brand_id", brandId),
    db.rpc("get_fix_payloads", { p_brand: brandId }),
  ]);
  if (list.error) throw new Error(list.error.message);
  if (unlocked.error) throw new Error(unlocked.error.message);
  const payloads = new Map(((unlocked.data ?? []) as { id: string; payload: unknown }[]).map((p) => [p.id, p.payload]));
  const locked = { kind: "brief", outline: [] };
  const rows = parseRows(FixRow, list.data.map((f) => ({ ...f, payload: payloads.get(f.id) ?? locked })), "fix");
  // Same order the generator uses: best lift for the effort first.
  const effortRank = { low: 1, medium: 2, high: 3 } as const;
  rows.sort((a, b) => b.projected_lift / effortRank[b.effort] - a.projected_lift / effortRank[a.effort]);
  const statuses: Record<string, Exclude<FixStatus, "open">> = {};
  for (const r of rows) if (r.status !== "open") statuses[r.id] = r.status;
  return { fixes: rows.map(fixFromRow), statuses };
}
