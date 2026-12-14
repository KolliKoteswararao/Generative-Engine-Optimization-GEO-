import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadResults, loadWorld } from "@/lib/data/db";
import { ProfileRow } from "@/lib/data/rows";
import type { Competitor } from "@/lib/data/types";
import { can, ENGINES_FOR, type Verdict } from "@/lib/billing/entitlements";
import type { PlanTier } from "@/lib/billing/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { citationGaps, findThreats } from "./analysis";
import { extractAnswer } from "./extract";
import { extractLive } from "./extract-llm";
import { generateFixes } from "./fixes/generate";
import { createPageChecker } from "./page-check";
import { buildResult, summarizeRun, toStoredCitations } from "./pipeline";
import { availableEngines, engineMode, getProvider } from "./providers";
import { ProviderError } from "./providers/http";
import { hashString } from "./seed";
import { ENGINES, type Engine, type EntityRef } from "./types";

/**
 * Scan orchestration. A run is processed in batches: one prompt across all of
 * the run's engines per call, so no request runs long. A lease in the DB stops
 * two workers from processing the same run. Only the service role writes here.
 */

export type ScanTrigger = "manual" | "scheduled" | "onboarding";

const LEASE_SECONDS = 240;

/* ---------------------------------------------------------------- creating */

export type CreateRunResult = { ok: true; runId: string } | { ok: false; reason: string; upgrade: boolean; status: number };

/** Checks the plan and quota, then queues a run. Pass `trigger: "scheduled"` from cron (no manual quota). */
export async function createScanRun(brandId: string, ownerId: string, trigger: ScanTrigger, db: SupabaseClient = createAdminClient()): Promise<CreateRunResult> {
  const [profile, prompts, open] = await Promise.all([
    db.from("profiles").select("id, email, full_name, plan, preferred_currency").eq("id", ownerId).maybeSingle(),
    db.from("prompts").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("owner_id", ownerId).eq("is_active", true),
    db.from("scan_runs").select("id").eq("brand_id", brandId).in("status", ["queued", "running"]).limit(1),
  ]);
  const plan: PlanTier = ProfileRow.safeParse(profile.data).data?.plan ?? "free";
  if (open.data?.length) return { ok: false, reason: "A scan for this brand is already running.", upgrade: false, status: 409 };
  if (!prompts.count) return { ok: false, reason: "Add at least one prompt before running a scan.", upgrade: false, status: 400 };

  let verdict: Verdict = { ok: true };
  if (trigger === "scheduled") verdict = can(plan, { type: "weekly_scans" });
  else {
    // scan_usage outlives deleted brands and skips failed scans; scan_runs does neither.
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [ever, thisWeek] = await Promise.all([
      db.from("scan_usage").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
      db.from("scan_usage").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("trigger", trigger).gte("created_at", weekAgo),
    ]);
    if (ever.error || thisWeek.error) return { ok: false, reason: "Your scan quota couldn’t be checked. Try again.", upgrade: false, status: 500 };
    verdict = can(
      plan,
      trigger === "manual"
        ? { type: "manual_scan", scansUsed: ever.count ?? 0, manualThisWeek: thisWeek.count ?? 0 }
        : { type: "first_scan", scansUsed: ever.count ?? 0, firstScansThisWeek: thisWeek.count ?? 0 },
    );
  }
  if (!verdict.ok) return { ...verdict, status: 402 };

  const engines = availableEngines(ENGINES_FOR[plan]);
  if (!engines.length) return { ok: false, reason: "No AI engine is configured on this server.", upgrade: false, status: 503 };

  const { data, error } = await db
    .from("scan_runs")
    .insert({
      brand_id: brandId,
      owner_id: ownerId,
      trigger,
      status: "queued",
      engines,
      is_mock: engineMode() === "mock",
      results_total: prompts.count * engines.length,
    })
    .select("id")
    .single();
  if (error?.code === "23505") return { ok: false, reason: "A scan for this brand is already running.", upgrade: false, status: 409 };
  if (error || !data) return { ok: false, reason: "The scan couldn’t be queued. Try again.", upgrade: false, status: 500 };
  return { ok: true, runId: String(data.id) };
}


/* -------------------------------------------------------------- processing */

export type BatchOutcome = "processed" | "finished" | "busy" | "missing";

interface RunInfo {
  id: string;
  brand_id: string;
  owner_id: string;
  engines: Engine[];
  status: string;
  cost_usd: number;
}

/** Process the next prompt of a run. Returns "finished" once the run is scored. */
export async function processNextBatch(runId: string, db: SupabaseClient = createAdminClient()): Promise<BatchOutcome> {
  const { data: claimed, error: leaseError } = await db.rpc("claim_scan_lease", { p_run: runId, p_seconds: LEASE_SECONDS });
  if (leaseError) throw new Error(`lease: ${leaseError.message}`);
  if (!claimed) return "busy";

  try {
    const { data: runData } = await db.from("scan_runs").select("id, brand_id, owner_id, engines, status, cost_usd").eq("id", runId).maybeSingle();
    if (!runData) return "missing";
    const run: RunInfo = { ...(runData as RunInfo), cost_usd: Number(runData.cost_usd ?? 0) };
    const engines = run.engines.filter((e): e is Engine => (ENGINES as readonly string[]).includes(e));

    const world = await loadWorld(db, run.brand_id, 1);
    if (!world) return "missing";
    const { brand, competitors, prompts } = world;

    const { data: existing } = await db.from("prompt_results").select("prompt_id, engine").eq("scan_run_id", runId);
    const done = new Set((existing ?? []).map((r: { prompt_id: string | null; engine: string }) => `${r.prompt_id}:${r.engine}`));
    const next = prompts.find((p) => engines.some((e) => !done.has(`${p.id}:${e}`)));

    if (!next) {
      await finalizeRun(db, run, engines, competitors);
      return "finished";
    }

    const brandRef: EntityRef = { name: brand.name, domain: brand.domain, aliases: brand.aliases };
    const known: EntityRef[] = competitors.map((c) => ({ name: c.name, domain: c.domain, aliases: [] }));
    const keyword = brand.keywords[0] ?? brand.industry;
    const live = engineMode() === "live";
    const checkPage = live ? createPageChecker(brandRef) : null;

    const todo = engines.filter((e) => !done.has(`${next.id}:${e}`));
    const outcomes = await Promise.all(
      todo.map(async (engine) => {
        const provider = getProvider(engine, { keyword, brand: brandRef, competitors: known });
        try {
          const answer = await provider.ask({ prompt: next.text });
          const extracted = live ? await extractLive(answer, brandRef, known) : extractAnswer(answer, brandRef, known);
          // Page checks are async; run them first, then classify synchronously.
          const mentioned = new Map<string, boolean>();
          if (checkPage) {
            await Promise.all(answer.citations.slice(0, 10).map(async (c) => mentioned.set(c.url, await checkPage(c.url))));
          }
          const citations = toStoredCitations(answer.citations.slice(0, 10), {
            brandDomain: brand.domain,
            competitors,
            mentionsBrand: (url, domain) => (checkPage ? (mentioned.get(url) ?? false) : hashString(`${domain}:${brand.domain}`) % 100 < 30),
          });
          const result = buildResult({
            id: crypto.randomUUID(),
            runId,
            promptId: next.id,
            engine,
            model: answer.model,
            answerText: answer.text,
            extracted,
            citations,
            competitors,
          });
          return { engine, ok: true as const, result, answer };
        } catch (err) {
          const message = err instanceof ProviderError ? err.message : `${engine} failed`;
          console.error(`[scan ${runId}] ${message}`);
          return { engine, ok: false as const, model: provider.model, message };
        }
      }),
    );

    const rows = outcomes.map((o) =>
      o.ok
        ? {
            id: o.result.id,
            scan_run_id: runId,
            prompt_id: next.id,
            brand_id: run.brand_id,
            owner_id: run.owner_id,
            engine: o.engine,
            model: o.result.model,
            prompt_text: next.text,
            answer_text: o.result.answerText.slice(0, 20_000),
            brand_mentioned: o.result.brandMentioned,
            brand_position: o.result.brandPosition,
            brand_cited: o.result.brandCited,
            sentiment: Math.round(o.result.sentiment * 100) / 100,
            result_score: Math.round(o.result.resultScore * 1000) / 1000,
            competitors_mentioned: o.result.ranking.map((e) => ({ name: e.name, position: e.position, is_brand: e.isBrand, competitor_id: e.competitorId })),
            latency_ms: o.answer.latencyMs,
            input_tokens: o.answer.inputTokens,
            output_tokens: o.answer.outputTokens,
            cost_usd: Math.round(o.answer.costUsd * 100_000) / 100_000,
          }
        : {
            scan_run_id: runId,
            prompt_id: next.id,
            brand_id: run.brand_id,
            owner_id: run.owner_id,
            engine: o.engine,
            model: o.model,
            prompt_text: next.text,
            error: o.message.slice(0, 300),
          },
    );
    const { error: insertError } = await db.from("prompt_results").upsert(rows, { onConflict: "scan_run_id,prompt_id,engine", ignoreDuplicates: true });
    if (insertError) throw new Error(`results: ${insertError.message}`);

    const citationRows = outcomes.flatMap((o) =>
      o.ok
        ? o.result.citations.map((c, i) => ({
            prompt_result_id: o.result.id,
            scan_run_id: runId,
            brand_id: run.brand_id,
            owner_id: run.owner_id,
            engine: o.engine,
            url: c.url.slice(0, 2000),
            domain: c.domain,
            title: c.title?.slice(0, 300) ?? null,
            position: i + 1,
            source_type: c.sourceType,
            mentions_brand: c.mentionsBrand,
            competitor_id: c.competitorId,
          }))
        : [],
    );
    if (citationRows.length) {
      const { error } = await db.from("citations").insert(citationRows);
      if (error) throw new Error(`citations: ${error.message}`);
    }

    const cost = outcomes.reduce((a, o) => a + (o.ok ? o.answer.costUsd : 0), 0);
    await db
      .from("scan_runs")
      .update({ results_done: done.size + rows.length, cost_usd: Math.round((run.cost_usd + cost) * 10_000) / 10_000 })
      .eq("id", runId);
    return "processed";
  } finally {
    await db.rpc("release_scan_lease", { p_run: runId });
  }
}

/* -------------------------------------------------------------- finishing */

async function finalizeRun(db: SupabaseClient, run: RunInfo, engines: Engine[], competitors: Competitor[]) {
  const { count: failed } = await db.from("prompt_results").select("id", { count: "exact", head: true }).eq("scan_run_id", run.id).not("error", "is", null);
  const results = (await loadResults(db, [run.id])).get(run.id) ?? [];
  const now = new Date().toISOString();

  if (!results.length) {
    await db.from("scan_runs").update({ status: "failed", error: "No engine returned an answer.", completed_at: now }).eq("id", run.id);
    return;
  }

  const s = summarizeRun(results, competitors, engines);
  const { error } = await db
    .from("scan_runs")
    .update({
      status: failed ? "partial" : "completed",
      visibility_score: s.score,
      share_of_voice: s.shareOfVoice,
      score_breakdown: {
        mention: s.breakdown.mention,
        position: s.breakdown.position,
        citation: s.breakdown.citation,
        sentiment: s.breakdown.sentiment,
        by_engine: s.byEngine,
        competitors: s.competitorScores,
        competitor_mentions: s.competitorMentions,
        brand_mentions: s.brandMentions,
      },
      results_done: results.length + (failed ?? 0),
      error: failed ? `${failed} engine answer${failed === 1 ? "" : "s"} failed` : null,
      completed_at: now,
    })
    .eq("id", run.id);
  if (error) throw new Error(`finalize: ${error.message}`);

  await db.from("brands").update({ last_scan_at: now }).eq("id", run.brand_id);
  await refreshFixes(db, run);
}

/** Regenerate fixes from the latest two runs. Upsert on dedupe_key never touches status, so user choices survive. */
async function refreshFixes(db: SupabaseClient, run: RunInfo) {
  const world = await loadWorld(db, run.brand_id, 2);
  const latestRun = world?.runs.at(-1);
  if (!world || !latestRun) return;
  const previousRun = world.runs.at(-2) ?? null;
  const latest = world.results.get(latestRun.id) ?? [];
  const previous = previousRun ? (world.results.get(previousRun.id) ?? []) : [];
  const fixes = generateFixes({
    brand: world.brand,
    competitors: world.competitors,
    prompts: world.prompts,
    latest,
    gaps: citationGaps(latest),
    threats: findThreats(latest, previous, latestRun, previousRun, world.competitors),
  });
  if (!fixes.length) return;
  const { error } = await db.from("fixes").upsert(
    fixes.map((f) => ({
      brand_id: run.brand_id,
      owner_id: run.owner_id,
      scan_run_id: run.id,
      type: f.type,
      title: f.title,
      description: f.description,
      payload: f.payload,
      impact: f.impact,
      effort: f.effort,
      projected_lift: f.projectedLift,
      dedupe_key: f.dedupeKey,
    })),
    { onConflict: "brand_id,dedupe_key" },
  );
  if (error) throw new Error(`fixes: ${error.message}`);
}

/** Runs that hold no live lease but aren't finished: a worker died mid-run. */
export async function findStalledRuns(db: SupabaseClient = createAdminClient()): Promise<string[]> {
  const cutoff = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data } = await db
    .from("scan_runs")
    .select("id, lease_until")
    .in("status", ["queued", "running"])
    .lt("created_at", cutoff)
    .or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`)
    .limit(20);
  return (data ?? []).map((r: { id: string }) => r.id);
}
