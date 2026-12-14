import type { Engine } from "../types";

/**
 * USD per 1M tokens, plus a per-request fee for the search/grounding step.
 * Defaults are estimates; set GEO_PRICE_<ENGINE>="input,output,perRequest"
 * (e.g. GEO_PRICE_OPENAI="1.25,10,0.01") to match your contract.
 */
const DEFAULTS: Record<Engine, [number, number, number]> = {
  openai: [1.25, 10, 0.01],
  perplexity: [1, 1, 0.005],
  gemini: [0.3, 2.5, 0.035],
  claude: [4, 20, 0.01],
};

export function priceFor(engine: Engine): { input: number; output: number; perRequest: number } {
  const raw = process.env[`GEO_PRICE_${engine.toUpperCase()}`];
  const parts = raw?.split(",").map(Number);
  const [input, output, perRequest] = parts && parts.length === 3 && parts.every(Number.isFinite) ? parts : DEFAULTS[engine];
  return { input: input ?? 0, output: output ?? 0, perRequest: perRequest ?? 0 };
}

export function estimateCost(engine: Engine, inputTokens: number, outputTokens: number, requests = 1): number {
  const p = priceFor(engine);
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000 + p.perRequest * requests;
}
