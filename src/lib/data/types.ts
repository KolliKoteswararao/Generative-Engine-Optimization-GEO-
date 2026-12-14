import type { ScoreBreakdown } from "@/lib/geo/score";
import type { Engine } from "@/lib/geo/types";

/** App-level models. They mirror supabase/migrations/0001_init.sql. */

export type PromptIntent = "discovery" | "best_of" | "comparison" | "alternatives" | "how_to" | "local";
export type CitationSource = "owned" | "competitor" | "review_site" | "directory" | "forum" | "media" | "wiki" | "social" | "other";
export type FixType = "json_ld" | "llms_txt" | "citation_target" | "content_gap" | "faq" | "entity_consistency";
export type FixStatus = "open" | "fixed" | "dismissed";
export type FixEffort = "low" | "medium" | "high";

export interface Brand {
  id: string;
  name: string;
  domain: string;
  industry: string;
  keywords: string[];
  description: string;
  aliases: string[];
}

export interface Competitor {
  id: string;
  brandId: string;
  name: string;
  domain: string;
}

export interface TrackedPrompt {
  id: string;
  brandId: string;
  text: string;
  intent: PromptIntent;
}

export interface StoredCitation {
  url: string;
  domain: string;
  title?: string;
  sourceType: CitationSource;
  /** Does the cited page mention the brand? */
  mentionsBrand: boolean;
  competitorId: string | null;
}

export interface RankedEntity {
  name: string;
  position: number;
  competitorId: string | null;
  isBrand: boolean;
}

export interface StoredResult {
  id: string;
  runId: string;
  promptId: string;
  engine: Engine;
  model: string;
  answerText: string;
  brandMentioned: boolean;
  brandPosition: number | null;
  brandCited: boolean;
  sentiment: number;
  resultScore: number;
  ranking: RankedEntity[];
  citations: StoredCitation[];
}

export interface ScanRun {
  id: string;
  brandId: string;
  completedAt: string;
  score: number;
  shareOfVoice: number;
  breakdown: ScoreBreakdown;
  byEngine: Record<Engine, number>;
  competitorScores: Record<string, number>;
  competitorMentions: Record<string, number>;
  brandMentions: number;
  resultsTotal: number;
  /** Engines this run asked. The Free plan scans two; byEngine is 0 for the others. */
  engines: Engine[];
  isMock: boolean;
}

export interface CitationGap {
  domain: string;
  sourceType: CitationSource;
  timesCited: number;
  engines: Engine[];
  promptIds: string[];
  /** Competitors named in the answers that cited this source. */
  competitorIds: string[];
  sampleUrl: string;
  sampleTitle?: string;
}

export interface CitationTarget {
  domain: string;
  url: string;
  sourceType: CitationSource;
  reason: string;
  action: string;
}

export type FixPayload =
  | { kind: "code"; language: "html" | "markdown" | "text"; filename: string; content: string }
  | { kind: "target"; target: CitationTarget }
  | { kind: "brief"; outline: string[] };

export interface Fix {
  id: string;
  brandId: string;
  type: FixType;
  title: string;
  description: string;
  payload: FixPayload;
  impact: 1 | 2 | 3 | 4 | 5;
  effort: FixEffort;
  projectedLift: number;
  dedupeKey: string;
}

export interface Threat {
  competitorId: string;
  /** Answers where this competitor now ranks and the brand lost its place or fell below it. */
  takenAnswers: { promptId: string; engine: Engine; theirPosition: number; yourPosition: number | null; yourPreviousPosition: number | null }[];
  scoreDelta: number;
  score: number;
}
