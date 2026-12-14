import type { Engine } from "./types";
import type { ScoreBand, ScoreBreakdown } from "./score";

/**
 * Wire protocol for the free scan, streamed as NDJSON (one event per line).
 * Competitor names never leave the server on the free tier: the client gets
 * stable ids and a masked placeholder of the same length.
 */

export interface ScanStartEvent {
  type: "start";
  scanId: string;
  brand: string;
  domain: string;
  prompts: string[];
  engines: Engine[];
  lockedEngines: Engine[];
  isMock: boolean;
}

export interface ScanStepEvent {
  type: "step";
  id: string;
  label: string;
  status: "running" | "done";
}

export interface ScanAnswerEvent {
  type: "answer";
  engine: Engine;
  promptIndex: number;
  brandMentioned: boolean;
  brandPosition: number | null;
  brandCited: boolean;
  /** Entities in the order the engine ranked them. "brand" = the user's brand. */
  ranking: { id: string; position: number }[];
  citationCount: number;
  latencyMs: number;
}

export interface CompetitorSummary {
  id: string;
  maskedName: string;
  score: number;
  mentions: number;
  avgPosition: number | null;
}

export interface ScanResultEvent {
  type: "result";
  scanId: string;
  score: number;
  band: ScoreBand;
  breakdown: ScoreBreakdown;
  shareOfVoice: number;
  answersTotal: number;
  brandMentions: number;
  brandAvgPosition: number | null;
  competitors: CompetitorSummary[];
  isMock: boolean;
}

export interface ScanErrorEvent {
  type: "error";
  message: string;
}

export type ScanEvent = ScanStartEvent | ScanStepEvent | ScanAnswerEvent | ScanResultEvent | ScanErrorEvent;
