import "server-only";
import { z } from "zod";
import type { Citation } from "../types";
import { postJson, ProviderError, withRetry } from "./http";
import { estimateCost } from "./pricing";
import type { EngineProvider } from "./types";

/** Perplexity Sonar. Sources come from search_results; the model never writes URLs itself. */
const Response = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  search_results: z.array(z.looseObject({ url: z.string(), title: z.string().nullable().optional() })).optional(),
  citations: z.array(z.string()).optional(),
  usage: z
    .looseObject({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      cost: z.looseObject({ total_cost: z.number() }).optional(),
    })
    .optional(),
});

export function parsePerplexity(raw: unknown): { text: string; citations: Citation[]; model?: string; inputTokens: number; outputTokens: number; reportedCost: number | null } {
  const parsed = Response.safeParse(raw);
  if (!parsed.success) throw new ProviderError("perplexity", null, "perplexity returned an unexpected response shape", false);
  const r = parsed.data;
  // Strip the [1][2] markers Sonar puts inline; positions come from the list text.
  const text = (r.choices[0]?.message.content ?? "").replace(/\[\d+\]/g, "").trim();
  const fromResults = (r.search_results ?? []).map((s) => ({ url: s.url, title: s.title ?? undefined }));
  const citations = fromResults.length ? fromResults : (r.citations ?? []).map((url) => ({ url }));
  return {
    text,
    citations,
    model: r.model,
    inputTokens: r.usage?.prompt_tokens ?? 0,
    outputTokens: r.usage?.completion_tokens ?? 0,
    reportedCost: r.usage?.cost?.total_cost ?? null,
  };
}

export function createPerplexityProvider(): EngineProvider {
  const key = process.env.PERPLEXITY_API_KEY;
  const model = process.env.PERPLEXITY_MODEL || "sonar";
  return {
    engine: "perplexity",
    model,
    async ask({ prompt, signal }) {
      if (!key) throw new ProviderError("perplexity", null, "PERPLEXITY_API_KEY is not set", false);
      const started = Date.now();
      const raw = await withRetry(() =>
        postJson("perplexity", "https://api.perplexity.ai/chat/completions", {
          headers: { Authorization: `Bearer ${key}` },
          body: { model, messages: [{ role: "user", content: prompt }] },
          signal,
        }),
      );
      const out = parsePerplexity(raw);
      if (!out.text) throw new ProviderError("perplexity", null, "perplexity returned an empty answer", true);
      return {
        engine: "perplexity",
        model: out.model ?? model,
        text: out.text,
        citations: out.citations,
        latencyMs: Date.now() - started,
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
        costUsd: out.reportedCost ?? estimateCost("perplexity", out.inputTokens, out.outputTokens),
        isMock: false,
      };
    },
  };
}
