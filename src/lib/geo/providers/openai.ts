import "server-only";
import { z } from "zod";
import type { Citation } from "../types";
import { postJson, ProviderError, withRetry } from "./http";
import { estimateCost } from "./pricing";
import type { EngineProvider } from "./types";

/** ChatGPT-equivalent: Responses API with the hosted web_search tool. */
const Response = z.object({
  model: z.string().optional(),
  output: z.array(
    z.looseObject({
      type: z.string(),
      content: z
        .array(
          z.looseObject({
            type: z.string(),
            text: z.string().optional(),
            annotations: z.array(z.looseObject({ type: z.string(), url: z.string().optional(), title: z.string().optional() })).optional(),
          }),
        )
        .optional(),
    }),
  ),
  usage: z.looseObject({ input_tokens: z.number(), output_tokens: z.number() }).optional(),
});

export function parseOpenAI(raw: unknown): { text: string; citations: Citation[]; model?: string; inputTokens: number; outputTokens: number; searches: number } {
  const parsed = Response.safeParse(raw);
  if (!parsed.success) throw new ProviderError("openai", null, "openai returned an unexpected response shape", false);
  const r = parsed.data;
  const parts = r.output.filter((o) => o.type === "message").flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text");
  const citations: Citation[] = parts
    .flatMap((p) => p.annotations ?? [])
    .filter((a) => a.type === "url_citation" && a.url)
    .map((a) => ({ url: a.url!, title: a.title }));
  return {
    text: parts.map((p) => p.text ?? "").join("\n").trim(),
    citations,
    model: r.model,
    inputTokens: r.usage?.input_tokens ?? 0,
    outputTokens: r.usage?.output_tokens ?? 0,
    searches: r.output.filter((o) => o.type === "web_search_call").length,
  };
}

export function createOpenAIProvider(): EngineProvider {
  const key = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || "gpt-5.4-mini";
  return {
    engine: "openai",
    model,
    async ask({ prompt, signal }) {
      if (!key) throw new ProviderError("openai", null, "OPENAI_API_KEY is not set", false);
      const started = Date.now();
      const raw = await withRetry(() =>
        postJson("openai", "https://api.openai.com/v1/responses", {
          headers: { Authorization: `Bearer ${key}` },
          body: { model, input: prompt, tools: [{ type: "web_search" }] },
          signal,
        }),
      );
      const out = parseOpenAI(raw);
      if (!out.text) throw new ProviderError("openai", null, "openai returned an empty answer", true);
      return {
        engine: "openai",
        model: out.model ?? model,
        text: out.text,
        citations: out.citations,
        latencyMs: Date.now() - started,
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
        costUsd: estimateCost("openai", out.inputTokens, out.outputTokens, Math.max(1, out.searches)),
        isMock: false,
      };
    },
  };
}
