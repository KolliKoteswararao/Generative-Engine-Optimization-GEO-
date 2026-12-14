import type { CitationGap, Competitor, ScanRun, StoredResult, Threat } from "@/lib/data/types";
import type { Engine } from "./types";

/** Third-party sources the engines cite that don't mention the brand. Most-cited first. */
export function citationGaps(results: StoredResult[]): CitationGap[] {
  const byDomain = new Map<string, CitationGap & { engineSet: Set<Engine>; promptSet: Set<string>; compSet: Set<string> }>();
  for (const r of results) {
    const named = r.ranking.filter((e) => e.competitorId).map((e) => e.competitorId as string);
    for (const c of r.citations) {
      if (c.mentionsBrand || c.sourceType === "owned") continue;
      let g = byDomain.get(c.domain);
      if (!g) {
        g = {
          domain: c.domain,
          sourceType: c.sourceType,
          timesCited: 0,
          engines: [],
          promptIds: [],
          competitorIds: [],
          sampleUrl: c.url,
          sampleTitle: c.title,
          engineSet: new Set(),
          promptSet: new Set(),
          compSet: new Set(),
        };
        byDomain.set(c.domain, g);
      }
      g.timesCited++;
      g.engineSet.add(r.engine);
      g.promptSet.add(r.promptId);
      named.forEach((id) => g.compSet.add(id));
    }
  }
  return [...byDomain.values()]
    .map(({ engineSet, promptSet, compSet, ...g }) => ({
      ...g,
      engines: [...engineSet],
      promptIds: [...promptSet],
      competitorIds: [...compSet],
    }))
    .sort((a, b) => b.timesCited - a.timesCited || b.engines.length - a.engines.length);
}

/**
 * Competitors that took answers from the brand between two runs: the brand
 * lost its place or dropped, and the competitor now ranks above it.
 */
export function findThreats(
  latest: StoredResult[],
  previous: StoredResult[],
  latestRun: ScanRun,
  previousRun: ScanRun | null,
  competitors: Competitor[],
): Threat[] {
  const prevByKey = new Map(previous.map((r) => [`${r.promptId}:${r.engine}`, r]));
  const threats = new Map<string, Threat>();

  for (const r of latest) {
    const before = prevByKey.get(`${r.promptId}:${r.engine}`);
    if (!before) continue;
    const prevPos = before.brandPosition;
    const nowPos = r.brandPosition;
    const lost = prevPos !== null && (nowPos === null || nowPos > prevPos);
    if (!lost) continue;

    // Credit one competitor per lost answer: whoever now holds the brand's old
    // spot, else the highest-ranked competitor that newly moved above the brand.
    const newlyAbove = r.ranking.filter((e) => {
      if (!e.competitorId) return false;
      if (nowPos !== null && e.position >= nowPos) return false;
      return !before.ranking.some((x) => x.competitorId === e.competitorId && x.position < (prevPos ?? 0));
    });
    const taker = newlyAbove.find((e) => e.position === prevPos) ?? newlyAbove[0];
    if (!taker?.competitorId) continue;

    const id = taker.competitorId;
    const t =
      threats.get(id) ??
      ({
        competitorId: id,
        takenAnswers: [],
        score: latestRun.competitorScores[id] ?? 0,
        scoreDelta: (latestRun.competitorScores[id] ?? 0) - (previousRun?.competitorScores[id] ?? 0),
      } satisfies Threat);
    t.takenAnswers.push({ promptId: r.promptId, engine: r.engine, theirPosition: taker.position, yourPosition: nowPos, yourPreviousPosition: prevPos });
    threats.set(id, t);
  }

  const known = new Set(competitors.map((c) => c.id));
  return [...threats.values()]
    .filter((t) => known.has(t.competitorId))
    .sort((a, b) => b.takenAnswers.length - a.takenAnswers.length || b.scoreDelta - a.scoreDelta);
}

/** Consecutive weeks, counting back from the latest, where the score held (dropped by at most 2 points) or rose. */
export function healthStreak(runs: ScanRun[]): number {
  let streak = 0;
  for (let i = runs.length - 1; i > 0; i--) {
    const now = runs[i];
    const before = runs[i - 1];
    if (!now || !before || now.score < before.score - 2) break;
    streak++;
  }
  return streak;
}

/** Monday (UTC) of the week an ISO timestamp falls in, as YYYY-MM-DD. */
export function weekKey(iso: string): string {
  const d = new Date(iso);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}

/**
 * The dashboard is weekly: extra manual scans in a week replace that week's
 * point rather than adding one. Input newest first; output keeps that order.
 */
export function latestPerWeek<T>(runsNewestFirst: T[], completedAt: (r: T) => string | null, weeks: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of runsNewestFirst) {
    const at = completedAt(r);
    if (!at) continue;
    const key = weekKey(at);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= weeks) break;
  }
  return out;
}
