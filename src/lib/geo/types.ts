export const ENGINES = ["openai", "perplexity", "gemini", "claude"] as const;
export type Engine = (typeof ENGINES)[number];

/** Engines we offer today. Everything public (copy, plans, scans) uses this list; add one only once its key is live. */
export const ACTIVE_ENGINES: readonly Engine[] = ["openai", "gemini"];

export const ENGINE_LABEL: Record<Engine, string> = {
  openai: "ChatGPT",
  perplexity: "Perplexity",
  gemini: "Gemini",
  claude: "Claude",
};

/** A brand or competitor as the scanner knows it. */
export interface EntityRef {
  name: string;
  domain: string;
  aliases: string[];
}

export interface Citation {
  url: string;
  title?: string;
}

/** Raw answer returned by one engine for one prompt. */
export interface EngineAnswer {
  engine: Engine;
  model: string;
  text: string;
  citations: Citation[];
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  isMock: boolean;
}

/** One recommended entity found in an answer, in the order the engine listed it. */
export interface ExtractedEntity {
  name: string;
  position: number;
  isBrand: boolean;
  cited: boolean;
}

export interface ExtractedResult {
  brandMentioned: boolean;
  brandPosition: number | null;
  brandCited: boolean;
  /** -1..1; heuristic in mock mode, extraction model in live mode */
  sentiment: number;
  entities: ExtractedEntity[];
  citedDomains: string[];
}
