import "server-only";
import { z } from "zod";
import { safeGet } from "../safe-fetch";
import type { Citation } from "../types";
import { postJson, ProviderError, withRetry } from "./http";
import { estimateCost } from "./pricing";
import type { EngineProvider } from "./types";

/** Gemini with Grounding with Google Search. */
const Response = z.object({
  modelVersion: z.string().optional(),
  candidates: z
    .array(
      z.looseObject({
        content: z.looseObject({ parts: z.array(z.looseObject({ text: z.string().optional() })).optional() }).optional(),
        groundingMetadata: z
          .looseObject({
            groundingChunks: z.array(z.looseObject({ web: z.looseObject({ uri: z.string(), title: z.string().optional() }).optional() })).optional(),
            webSearchQueries: z.array(z.string()).optional(),
          })
          .optional(),
      }),
    )
    .min(1),
  usageMetadata: z.looseObject({ promptTokenCount: z.number().optional(), candidatesTokenCount: z.number().optional() }).optional(),
});

const REDIRECT_HOST = /(^|\.)vertexaisearch\.cloud\.google\.com$/;
const DOMAIN_LIKE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export function parseGemini(raw: unknown): { text: string; citations: Citation[]; model?: string; inputTokens: number; outputTokens: number; searches: number } {
  const parsed = Response.safeParse(raw);
  if (!parsed.success) throw new ProviderError("gemini", null, "gemini returned an unexpected response shape", false);
  const c = parsed.data.candidates[0]!;
  const text = (c.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  const citations = (c.groundingMetadata?.groundingChunks ?? []).flatMap((g) => (g.web ? [{ url: g.web.uri, title: g.web.title }] : []));
  return {
    text,
    citations,
    model: parsed.data.modelVersion,
    inputTokens: parsed.data.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: parsed.data.usageMetadata?.candidatesTokenCount ?? 0,
    searches: c.groundingMetadata?.webSearchQueries?.length ?? 0,
  };
}

/**
 * Grounding chunks point at a Google redirect; the chunk title is the source
 * domain. Follow the redirect to get the real page, or fall back to the domain.
 */
export async function resolveGroundingUrl(c: Citation): Promise<Citation> {
  let host = "";
  try {
    host = new URL(c.url).hostname;
  } catch {
    return c;
  }
  if (!REDIRECT_HOST.test(host)) return c;
  try {
    const { finalUrl } = await safeGet(c.url, { bodyLimit: 0, timeoutMs: 4000 });
    if (!REDIRECT_HOST.test(new URL(finalUrl).hostname)) return { url: finalUrl, title: c.title };
  } catch {
    // fall through
  }
  return c.title && DOMAIN_LIKE.test(c.title) ? { url: `https://${c.title.toLowerCase()}/`, title: c.title } : c;
}

export function createGeminiProvider(): EngineProvider {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  return {
    engine: "gemini",
    model,
    async ask({ prompt, signal }) {
      if (!key) throw new ProviderError("gemini", null, "GEMINI_API_KEY is not set", false);
      const started = Date.now();
      const raw = await withRetry(() =>
        postJson("gemini", `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          headers: { "x-goog-api-key": key },
          body: { contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }] },
          signal,
        }),
      );
      const out = parseGemini(raw);
      if (!out.text) throw new ProviderError("gemini", null, "gemini returned an empty answer", true);
      const citations = await Promise.all(out.citations.slice(0, 8).map(resolveGroundingUrl));
      return {
        engine: "gemini",
        model: out.model ?? model,
        text: out.text,
        citations,
        latencyMs: Date.now() - started,
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
        costUsd: estimateCost("gemini", out.inputTokens, out.outputTokens, Math.max(1, out.searches)),
        isMock: false,
      };
    },
  };
}
