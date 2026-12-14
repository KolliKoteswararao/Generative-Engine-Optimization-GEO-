import { connection } from "next/server";
import "server-only";
import { cache } from "react";
import { citationGaps, findThreats, healthStreak } from "@/lib/geo/analysis";
import { generateFixes } from "@/lib/geo/fixes/generate";
import { ACTIVE_ENGINES, ENGINES, type Engine } from "@/lib/geo/types";
import type { PlanTier } from "@/lib/billing/plans";
import { createClient, getUser, type SessionUser } from "@/lib/supabase/server";
import { BRAND_COLS, brandFromRow, loadFixes, loadWorld, type ActiveRun, type DbWorld } from "./db";
import { demoWorlds, type BrandWorld } from "./demo";
import { BrandRow, parseRows, ProfileRow } from "./rows";
import type { Brand, CitationGap, Competitor, Fix, FixStatus, ScanRun, StoredResult, Threat, TrackedPrompt } from "./types";

/**
 * Read API for the workspace. Demo brands (lumora, halcyon-dental) come from
 * the seeded demo world; every other brand id is read from Supabase as the
 * signed-in user, so RLS decides what is visible.
 */

export const DEMO_BRAND_IDS = ["lumora", "halcyon-dental"] as const;
export const isDemoBrand = (id: string) => (DEMO_BRAND_IDS as readonly string[]).includes(id);

export interface Workspace {
  user: SessionUser | null;
  plan: PlanTier;
  brands: Brand[];
  /** Active tracked prompts across all brands (plan limit is account-wide). */
  promptsUsed: number;
  /** Showing the demo workspace (signed out, or Supabase not configured). */
  isDemo: boolean;
}

export const getWorkspace = cache(async (): Promise<Workspace> => {
  // Always per request: who is signed in decides everything below, even when auth isn't configured at build time.
  await connection();
  const user = await getUser();
  const db = user ? await createClient() : null;
  if (!user || !db) {
    const worlds = await demoWorlds();
    return { user: null, plan: "agency", brands: worlds.map((w) => w.brand), promptsUsed: worlds.reduce((a, w) => a + w.prompts.length, 0), isDemo: true };
  }
  const [profile, brands, prompts] = await Promise.all([
    db.from("profiles").select("id, email, full_name, plan, preferred_currency").eq("id", user.id).maybeSingle(),
    db.from("brands").select(BRAND_COLS).order("created_at"),
    db.from("prompts").select("id", { count: "exact", head: true }).eq("is_active", true),
  ]);
  const plan = ProfileRow.safeParse(profile.data);
  return {
    user,
    plan: plan.success ? plan.data.plan : "free",
    brands: parseRows(BrandRow, brands.data, "brand").map(brandFromRow),
    promptsUsed: prompts.count ?? 0,
    isDemo: false,
  };
});

const getWorld = cache(async (brandId: string): Promise<BrandWorld | DbWorld | null> => {
  if (isDemoBrand(brandId)) return (await demoWorlds()).find((w) => w.brand.id === brandId) ?? null;
  if (!(await getUser())) return null;
  const db = await createClient();
  return db ? loadWorld(db, brandId) : null;
});

export interface BrandState {
  brand: Brand;
  isDemo: boolean;
  hasResults: boolean;
  activeRun: ActiveRun | null;
  promptCount: number;
  competitorCount: number;
}

/** Enough to decide between the dashboard and the "first scan running" view. */
export const getBrandState = cache(async (brandId: string): Promise<BrandState | null> => {
  const world = await getWorld(brandId);
  if (!world) return null;
  return {
    brand: world.brand,
    isDemo: isDemoBrand(brandId),
    hasResults: world.runs.length > 0,
    activeRun: "activeRun" in world ? world.activeRun : null,
    promptCount: world.prompts.length,
    competitorCount: world.competitors.length,
  };
});

interface Snapshot {
  world: BrandWorld;
  latestRun: ScanRun;
  previousRun: ScanRun | null;
  latest: StoredResult[];
  previous: StoredResult[];
  /** Results across the last four weeks, for steadier citation stats. */
  recent: StoredResult[];
}

const getSnapshot = cache(async (brandId: string): Promise<Snapshot | null> => {
  const world = await getWorld(brandId);
  const latestRun = world?.runs.at(-1);
  if (!world || !latestRun) return null;
  const previousRun = world.runs.at(-2) ?? null;
  return {
    world,
    latestRun,
    previousRun,
    latest: world.results.get(latestRun.id) ?? [],
    previous: previousRun ? (world.results.get(previousRun.id) ?? []) : [],
    recent: world.runs.slice(-4).flatMap((r) => world.results.get(r.id) ?? []),
  };
});

const getThreats = cache(async (brandId: string): Promise<Threat[]> => {
  const s = await getSnapshot(brandId);
  if (!s) return [];
  return findThreats(s.latest, s.previous, s.latestRun, s.previousRun, s.world.competitors);
});

const getDbFixes = cache(async (brandId: string) => {
  const db = await createClient();
  return db ? loadFixes(db, brandId) : { fixes: [], statuses: {} };
});

/** Saved fix statuses for a Supabase brand; null for demo brands (kept in the browser). */
export async function getFixStatuses(brandId: string): Promise<Record<string, Exclude<FixStatus, "open">> | null> {
  if (isDemoBrand(brandId)) return null;
  return (await getDbFixes(brandId)).statuses;
}

export const getFixes = cache(async (brandId: string): Promise<Fix[]> => {
  if (!isDemoBrand(brandId)) return (await getDbFixes(brandId)).fixes;
  const s = await getSnapshot(brandId);
  if (!s) return [];
  return generateFixes({
    brand: s.world.brand,
    competitors: s.world.competitors,
    prompts: s.world.prompts,
    latest: s.latest,
    gaps: citationGaps(s.latest),
    threats: await getThreats(brandId),
  });
});

/* ------------------------------------------------------------- view models */

export interface BrandHeader {
  brand: Brand;
  latestRun: ScanRun;
  previousRun: ScanRun | null;
  promptCount: number;
}

export async function getBrandHeader(brandId: string): Promise<BrandHeader | null> {
  const s = await getSnapshot(brandId);
  if (!s) return null;
  return { brand: s.world.brand, latestRun: s.latestRun, previousRun: s.previousRun, promptCount: s.world.prompts.length };
}

export interface PulseData {
  brand: Brand;
  latestRun: ScanRun;
  previousRun: ScanRun | null;
  history: { runId: string; completedAt: string; score: number; topCompetitor: number }[];
  topCompetitor: Competitor | null;
  /** `scanned: false` = not on the plan that ran the latest scan; show that, not a 0. */
  engines: { engine: Engine; scanned: boolean; score: number; delta: number | null; series: number[] }[];
  threats: (Threat & { competitor: Competitor })[];
  leaderboard: { id: string; name: string; score: number; delta: number | null; isBrand: boolean }[];
  streakWeeks: number;
  fixes: Fix[];
  prompts: TrackedPrompt[];
}

export async function getPulse(brandId: string): Promise<PulseData | null> {
  const s = await getSnapshot(brandId);
  if (!s) return null;
  const { world, latestRun, previousRun } = s;
  const compById = new Map(world.competitors.map((c) => [c.id, c]));

  // The competitor to beat: highest score in the latest run.
  const topId = Object.entries(latestRun.competitorScores).sort((a, b) => b[1] - a[1])[0]?.[0];
  const topCompetitor = topId ? (compById.get(topId) ?? null) : null;

  const leaderboard = [
    { id: "brand", name: world.brand.name, score: latestRun.score, delta: previousRun ? latestRun.score - previousRun.score : null, isBrand: true },
    ...world.competitors.map((c) => ({
      id: c.id,
      name: c.name,
      score: latestRun.competitorScores[c.id] ?? 0,
      delta: previousRun ? (latestRun.competitorScores[c.id] ?? 0) - (previousRun.competitorScores[c.id] ?? 0) : null,
      isBrand: false,
    })),
  ].sort((a, b) => b.score - a.score);

  const threats = (await getThreats(brandId))
    .map((t) => ({ ...t, competitor: compById.get(t.competitorId) }))
    .filter((t): t is Threat & { competitor: Competitor } => Boolean(t.competitor));

  return {
    brand: world.brand,
    latestRun,
    previousRun,
    history: world.runs.map((r) => ({
      runId: r.id,
      completedAt: r.completedAt,
      score: r.score,
      topCompetitor: topId ? (r.competitorScores[topId] ?? 0) : 0,
    })),
    topCompetitor,
    engines: ACTIVE_ENGINES.map((engine) => {
      const scanned = latestRun.engines.includes(engine);
      return {
        engine,
        scanned,
        score: latestRun.byEngine[engine],
        delta: scanned && previousRun?.engines.includes(engine) ? latestRun.byEngine[engine] - previousRun.byEngine[engine] : null,
        series: world.runs.filter((r) => r.engines.includes(engine)).map((r) => r.byEngine[engine]),
      };
    }),
    threats,
    leaderboard,
    streakWeeks: healthStreak(world.runs),
    fixes: await getFixes(brandId),
    prompts: world.prompts,
  };
}

export interface PromptRow {
  prompt: TrackedPrompt;
  cells: Record<Engine, StoredResult | undefined>;
  /** Average result score per run, oldest first. */
  trend: number[];
}

export async function getPromptMatrix(brandId: string): Promise<{ brand: Brand; rows: PromptRow[]; competitors: Competitor[]; runAt: string } | null> {
  const s = await getSnapshot(brandId);
  if (!s) return null;
  const rows = s.world.prompts.map((prompt) => {
    const cells = Object.fromEntries(ENGINES.map((e) => [e, s.latest.find((r) => r.promptId === prompt.id && r.engine === e)])) as PromptRow["cells"];
    const trend = s.world.runs.map((run) => {
      const rs = (s.world.results.get(run.id) ?? []).filter((r) => r.promptId === prompt.id);
      return rs.length ? Math.round((rs.reduce((a, r) => a + r.resultScore, 0) / rs.length) * 100) : 0;
    });
    return { prompt, cells, trend };
  });
  return { brand: s.world.brand, rows, competitors: s.world.competitors, runAt: s.latestRun.completedAt };
}

export interface CompetitorReport {
  brand: Brand;
  latestRun: ScanRun;
  rows: {
    id: string;
    name: string;
    domain: string;
    isBrand: boolean;
    score: number;
    delta: number | null;
    mentions: number;
    avgPosition: number | null;
    /** Answers where this competitor ranked above the brand (or the brand was absent). */
    beatsYou: number;
    series: number[];
  }[];
  totalAnswers: number;
  threats: (Threat & { competitor: Competitor })[];
}

export async function getCompetitorReport(brandId: string): Promise<CompetitorReport | null> {
  const s = await getSnapshot(brandId);
  if (!s) return null;
  const { world, latestRun, previousRun, latest } = s;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  const brandPositions = latest.map((r) => r.brandPosition).filter((p): p is number => p !== null);
  const rows: CompetitorReport["rows"] = [
    {
      id: "brand",
      name: world.brand.name,
      domain: world.brand.domain,
      isBrand: true,
      score: latestRun.score,
      delta: previousRun ? latestRun.score - previousRun.score : null,
      mentions: latestRun.brandMentions,
      avgPosition: avg(brandPositions),
      beatsYou: 0,
      series: world.runs.map((r) => r.score),
    },
    ...world.competitors.map((c) => {
      const positions = latest.flatMap((r) => r.ranking.filter((e) => e.competitorId === c.id).map((e) => e.position));
      const beatsYou = latest.filter((r) => {
        const e = r.ranking.find((x) => x.competitorId === c.id);
        return e && (r.brandPosition === null || e.position < r.brandPosition);
      }).length;
      return {
        id: c.id,
        name: c.name,
        domain: c.domain,
        isBrand: false,
        score: latestRun.competitorScores[c.id] ?? 0,
        delta: previousRun ? (latestRun.competitorScores[c.id] ?? 0) - (previousRun.competitorScores[c.id] ?? 0) : null,
        mentions: latestRun.competitorMentions[c.id] ?? 0,
        avgPosition: avg(positions),
        beatsYou,
        series: world.runs.map((r) => r.competitorScores[c.id] ?? 0),
      };
    }),
  ].sort((a, b) => b.score - a.score);

  const compById = new Map(world.competitors.map((c) => [c.id, c]));
  const threats = (await getThreats(brandId))
    .map((t) => ({ ...t, competitor: compById.get(t.competitorId) }))
    .filter((t): t is Threat & { competitor: Competitor } => Boolean(t.competitor));

  return { brand: world.brand, latestRun, rows, totalAnswers: latest.length, threats };
}

export interface CitationReport {
  brand: Brand;
  gaps: CitationGap[];
  competitors: Competitor[];
  prompts: TrackedPrompt[];
  totalAnswers: number;
  domainsCited: number;
  domainsMentioningYou: number;
  ownedCitations: number;
}

export async function getCitationReport(brandId: string): Promise<CitationReport | null> {
  const s = await getSnapshot(brandId);
  if (!s) return null;
  const all = s.recent.flatMap((r) => r.citations);
  const domains = new Set(all.map((c) => c.domain));
  const mentioning = new Set(all.filter((c) => c.mentionsBrand).map((c) => c.domain));
  return {
    brand: s.world.brand,
    gaps: citationGaps(s.recent),
    competitors: s.world.competitors,
    prompts: s.world.prompts,
    totalAnswers: s.recent.length,
    domainsCited: domains.size,
    domainsMentioningYou: mentioning.size,
    ownedCitations: all.filter((c) => c.sourceType === "owned").length,
  };
}
