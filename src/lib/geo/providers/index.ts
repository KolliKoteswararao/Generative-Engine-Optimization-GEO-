import "server-only";
import type { Engine, EntityRef } from "../types";
import { createAnthropicProvider } from "./anthropic";
import { createGeminiProvider } from "./gemini";
import { createMockProvider } from "./mock";
import { createOpenAIProvider } from "./openai";
import { createPerplexityProvider } from "./perplexity";
import type { EngineProvider } from "./types";

export type EngineMode = "mock" | "live";

export function engineMode(): EngineMode {
  return process.env.GEO_ENGINE_MODE === "live" ? "live" : "mock";
}

const KEY_FOR: Record<Engine, string> = {
  openai: "OPENAI_API_KEY",
  perplexity: "PERPLEXITY_API_KEY",
  gemini: "GEMINI_API_KEY",
  claude: "ANTHROPIC_API_KEY",
};

/** Engines that can actually answer right now (all four in mock mode). */
export function availableEngines(engines: readonly Engine[]): Engine[] {
  if (engineMode() === "mock") return [...engines];
  return engines.filter((e) => Boolean(process.env[KEY_FOR[e]]));
}

interface ProviderContext {
  keyword: string;
  brand: EntityRef;
  competitors: EntityRef[];
}

export function getProvider(engine: Engine, ctx: ProviderContext): EngineProvider {
  if (engineMode() === "mock") return createMockProvider(engine, ctx);
  switch (engine) {
    case "openai":
      return createOpenAIProvider();
    case "perplexity":
      return createPerplexityProvider();
    case "gemini":
      return createGeminiProvider();
    case "claude":
      return createAnthropicProvider();
  }
}
