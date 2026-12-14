import type { Competitor, ScanRun, StoredCitation, StoredResult } from "@/lib/data/types";
import { classifySource } from "./classify-source";
import { domainOf } from "./domain";
import { aggregateScore, resultScore, type ResultSignals } from "./score";
import { ENGINES, type Citation, type Engine, type ExtractedResult } from "./types";

/**
 * The shared middle of every scan, live or demo:
 * engine answer + extraction -> StoredResult -> run summary.
 */

export interface CitationContext {
  brandDomain: string;
  competitors: Competitor[];
  /** Does the cited page mention the brand? Live mode checks the page; demo mode uses a stable hash. */
  mentionsBrand: (url: string, domain: string) => boolean;
}

export function toStoredCitations(citations: Citation[], ctx: CitationContext): StoredCitation[] {
  const seen = new Set<string>();
  const out: StoredCitation[] = [];
  const compDomains = ctx.competitors.map((c) => c.domain).filter(Boolean);
  for (const c of citations) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    const domain = domainOf(c.url);
    if (!domain) continue;
    const sourceType = classifySource(domain, ctx.brandDomain, compDomains);
    const comp = ctx.competitors.find((x) => x.domain && (domain === x.domain || domain.endsWith(`.${x.domain}`)));
    out.push({
      url: c.url,
      domain,
      title: c.title,
      sourceType,
      mentionsBrand: sourceType === "owned" || (sourceType !== "competitor" && ctx.mentionsBrand(c.url, domain)),
      competitorId: comp?.id ?? null,
    });
  }
  return out;
}

export interface ResultInput {
  id: string;
  runId: string;
  promptId: string;
  engine: Engine;
  model: string;
  answerText: string;
  extracted: ExtractedResult;
  citations: StoredCitation[];
  competitors: Competitor[];
}

export function buildResult(input: ResultInput): StoredResult {
  const { extracted: ex } = input;
  const compIdByName = new Map(input.competitors.map((c) => [c.name.toLowerCase(), c.id]));
  const signals: ResultSignals = { mentioned: ex.brandMentioned, position: ex.brandPosition, cited: ex.brandCited, sentiment: ex.sentiment };
  return {
    id: input.id,
    runId: input.runId,
    promptId: input.promptId,
    engine: input.engine,
    model: input.model,
    answerText: input.answerText,
    brandMentioned: ex.brandMentioned,
    brandPosition: ex.brandPosition,
    brandCited: ex.brandCited,
    sentiment: ex.sentiment,
    resultScore: resultScore(signals),
    ranking: ex.entities.map((e) => ({
      name: e.name,
      position: e.position,
      isBrand: e.isBrand,
      competitorId: e.isBrand ? null : (compIdByName.get(e.name.toLowerCase()) ?? null),
    })),
    citations: input.citations,
  };
}

export type RunSummary = Pick<
  ScanRun,
  "score" | "shareOfVoice" | "breakdown" | "byEngine" | "competitorScores" | "competitorMentions" | "brandMentions" | "resultsTotal"
>;

const toSignals = (rs: StoredResult[]): ResultSignals[] =>
  rs.map((r) => ({ mentioned: r.brandMentioned, position: r.brandPosition, cited: r.brandCited, sentiment: r.sentiment }));

/** Score, share of voice and per-competitor scores for one run, using the same formula for everyone. */
export function summarizeRun(results: StoredResult[], competitors: Competitor[], engines: readonly Engine[] = ENGINES): RunSummary {
  const { score, breakdown } = aggregateScore(toSignals(results));
  const byEngine = Object.fromEntries(
    ENGINES.map((e) => [e, engines.includes(e) ? aggregateScore(toSignals(results.filter((r) => r.engine === e))).score : 0]),
  ) as Record<Engine, number>;

  const competitorScores: Record<string, number> = {};
  const competitorMentions: Record<string, number> = {};
  for (const c of competitors) {
    const sig = results.map((r) => {
      const e = r.ranking.find((x) => x.competitorId === c.id);
      return { mentioned: Boolean(e), position: e?.position ?? null, cited: r.citations.some((x) => x.competitorId === c.id), sentiment: e ? 0.6 : 0 };
    });
    competitorScores[c.id] = aggregateScore(sig).score;
    competitorMentions[c.id] = sig.filter((s) => s.mentioned).length;
  }
  const brandMentions = results.filter((r) => r.brandMentioned).length;
  const totalMentions = brandMentions + Object.values(competitorMentions).reduce((a, b) => a + b, 0);

  return {
    score,
    shareOfVoice: totalMentions ? Math.round((brandMentions / totalMentions) * 100) : 0,
    breakdown,
    byEngine,
    competitorScores,
    competitorMentions,
    brandMentions,
    resultsTotal: results.length,
  };
}
