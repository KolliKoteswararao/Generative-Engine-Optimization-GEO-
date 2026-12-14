import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { anthropic, FALLBACK_BETA, hasAnthropic } from "../anthropic-client";
import type { Citation } from "../types";
import { ProviderError } from "./http";
import { estimateCost } from "./pricing";
import type { EngineProvider } from "./types";

/** Claude with the server-side web search tool, answering the buyer question as asked. */

export function collectClaudeAnswer(blocks: BetaContentBlock[]): { text: string; citations: Citation[] } {
  const cited: Citation[] = [];
  const searched: Citation[] = [];
  let text = "";
  for (const b of blocks) {
    if (b.type === "text") {
      text += b.text;
      for (const c of b.citations ?? []) {
        if (c.type === "web_search_result_location") cited.push({ url: c.url, title: c.title ?? undefined });
      }
    } else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      // Errors come back as an object, results as a list.
      for (const r of b.content) if (r.type === "web_search_result") searched.push({ url: r.url, title: r.title });
    }
  }
  // Prefer the sources Claude actually cited; fall back to what it searched.
  return { text: text.trim(), citations: cited.length ? cited : searched.slice(0, 5) };
}

export function createAnthropicProvider(): EngineProvider {
  const model = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
  return {
    engine: "claude",
    model,
    async ask({ prompt, signal }) {
      if (!hasAnthropic()) throw new ProviderError("claude", null, "ANTHROPIC_API_KEY is not set", false);
      const started = Date.now();
      const messages: BetaMessageParam[] = [{ role: "user", content: prompt }];
      const content: BetaContentBlock[] = [];
      let inputTokens = 0;
      let outputTokens = 0;
      let searches = 0;
      let servedBy = model;

      try {
        // A long search turn can pause; send it back so the server continues (at most twice).
        for (let turn = 0; turn < 3; turn++) {
          const res = await anthropic().beta.messages.create(
            {
              model,
              max_tokens: 16000,
              betas: [FALLBACK_BETA],
              fallbacks: "default",
              tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }],
              messages,
            },
            { signal },
          );
          inputTokens += res.usage.input_tokens;
          outputTokens += res.usage.output_tokens;
          searches += res.usage.server_tool_use?.web_search_requests ?? 0;
          servedBy = res.model;
          content.push(...res.content);
          if (res.stop_reason === "refusal") {
            throw new ProviderError("claude", null, `claude declined to answer (${res.stop_details?.category ?? "policy"})`, false);
          }
          if (res.stop_reason !== "pause_turn") break;
          messages.push({ role: "assistant", content: res.content });
        }
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        if (err instanceof Anthropic.RateLimitError) throw new ProviderError("claude", 429, "claude rate limited", true);
        if (err instanceof Anthropic.AuthenticationError) throw new ProviderError("claude", 401, "claude rejected the API key", false);
        if (err instanceof Anthropic.BadRequestError) throw new ProviderError("claude", 400, "claude rejected the request", false);
        if (err instanceof Anthropic.APIError) throw new ProviderError("claude", err.status ?? null, `claude returned HTTP ${err.status ?? "error"}`, true);
        throw new ProviderError("claude", null, "claude request failed", true);
      }

      const out = collectClaudeAnswer(content);
      if (!out.text) throw new ProviderError("claude", null, "claude returned an empty answer", true);
      return {
        engine: "claude",
        model: servedBy,
        text: out.text,
        citations: out.citations,
        latencyMs: Date.now() - started,
        inputTokens,
        outputTokens,
        costUsd: estimateCost("claude", inputTokens, outputTokens, Math.max(1, searches)),
        isMock: false,
      };
    },
  };
}
