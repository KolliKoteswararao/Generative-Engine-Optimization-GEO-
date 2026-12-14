import type { Engine, EngineAnswer } from "../types";

export interface AskOptions {
  prompt: string;
  signal?: AbortSignal;
}

/**
 * One AI engine. Live adapters (OpenAI, Perplexity, Gemini, Claude) must run
 * with web search / grounding on, so answers match what real users see.
 */
export interface EngineProvider {
  engine: Engine;
  model: string;
  ask(options: AskOptions): Promise<EngineAnswer>;
}
