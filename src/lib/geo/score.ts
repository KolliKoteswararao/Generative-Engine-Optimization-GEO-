/**
 * Visibility Score — see CLAUDE.md §7.
 * resultScore = 0.45·mentioned + 0.25·position + 0.20·cited + 0.10·sentiment01
 * VisibilityScore = round(100 · mean(resultScore))
 */

export const SCORE_WEIGHTS = { mention: 0.45, position: 0.25, citation: 0.2, sentiment: 0.1 } as const;

export function positionScore(position: number | null): number {
  if (position === null) return 0;
  if (position === 1) return 1;
  if (position === 2) return 0.8;
  if (position === 3) return 0.6;
  if (position <= 5) return 0.4;
  return 0.2;
}

export interface ResultSignals {
  mentioned: boolean;
  position: number | null;
  cited: boolean;
  /** -1..1 */
  sentiment: number;
}

export interface ScoreBreakdown {
  mention: number;
  position: number;
  citation: number;
  sentiment: number;
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

export function resultScore(r: ResultSignals): number {
  const s01 = r.mentioned ? clamp01((r.sentiment + 1) / 2) : 0;
  return (
    SCORE_WEIGHTS.mention * (r.mentioned ? 1 : 0) +
    SCORE_WEIGHTS.position * positionScore(r.position) +
    SCORE_WEIGHTS.citation * (r.cited ? 1 : 0) +
    SCORE_WEIGHTS.sentiment * s01
  );
}

export function aggregateScore(results: ResultSignals[]): { score: number; breakdown: ScoreBreakdown } {
  if (results.length === 0) {
    return { score: 0, breakdown: { mention: 0, position: 0, citation: 0, sentiment: 0 } };
  }
  const n = results.length;
  const mean = (f: (r: ResultSignals) => number) => results.reduce((a, r) => a + f(r), 0) / n;
  const breakdown: ScoreBreakdown = {
    mention: mean((r) => (r.mentioned ? 1 : 0)),
    position: mean((r) => positionScore(r.position)),
    citation: mean((r) => (r.cited ? 1 : 0)),
    sentiment: mean((r) => (r.mentioned ? clamp01((r.sentiment + 1) / 2) : 0)),
  };
  return { score: Math.round(100 * mean(resultScore)), breakdown };
}

export type ScoreBand = "Invisible" | "Emerging" | "Competitive" | "Dominant";

export function scoreBand(score: number): ScoreBand {
  if (score < 25) return "Invisible";
  if (score < 50) return "Emerging";
  if (score < 75) return "Competitive";
  return "Dominant";
}
