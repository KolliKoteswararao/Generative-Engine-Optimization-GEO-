import type { BetaContentBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { describe, expect, it } from "vitest";
import { collectClaudeAnswer } from "@/lib/geo/providers/anthropic";
import { parseGemini, resolveGroundingUrl } from "@/lib/geo/providers/gemini";
import { ProviderError } from "@/lib/geo/providers/http";
import { parseOpenAI } from "@/lib/geo/providers/openai";
import { parsePerplexity } from "@/lib/geo/providers/perplexity";
import { estimateCost } from "@/lib/geo/providers/pricing";

describe("OpenAI Responses parsing", () => {
  const raw = {
    model: "gpt-x",
    output: [
      { type: "web_search_call", id: "ws_1", status: "completed" },
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: "1. Acme CRM\n2. Beta CRM",
            annotations: [
              { type: "url_citation", url: "https://g2.com/crm", title: "G2" },
              { type: "file_citation", file_id: "f" },
            ],
          },
        ],
      },
    ],
    usage: { input_tokens: 1200, output_tokens: 300 },
  };
  it("collects text, url citations and the search count", () => {
    const out = parseOpenAI(raw);
    expect(out.text).toBe("1. Acme CRM\n2. Beta CRM");
    expect(out.citations).toEqual([{ url: "https://g2.com/crm", title: "G2" }]);
    expect(out.searches).toBe(1);
    expect(out.inputTokens).toBe(1200);
  });
  it("rejects an unexpected shape without leaking it", () => {
    expect(() => parseOpenAI({ nope: true })).toThrow(ProviderError);
  });
});

describe("Perplexity Sonar parsing", () => {
  it("prefers search_results, strips [n] markers and uses the reported cost", () => {
    const out = parsePerplexity({
      model: "sonar",
      choices: [{ message: { content: "Acme is best [1][2]." } }],
      search_results: [{ url: "https://reddit.com/r/crm", title: "r/crm" }],
      citations: ["https://ignored.example"],
      usage: { prompt_tokens: 10, completion_tokens: 20, cost: { total_cost: 0.0061 } },
    });
    expect(out.text).toBe("Acme is best .");
    expect(out.citations).toEqual([{ url: "https://reddit.com/r/crm", title: "r/crm" }]);
    expect(out.reportedCost).toBe(0.0061);
  });
  it("falls back to the citations list", () => {
    const out = parsePerplexity({ choices: [{ message: { content: "x" } }], citations: ["https://a.com/"] });
    expect(out.citations).toEqual([{ url: "https://a.com/" }]);
  });
});

describe("Gemini grounding parsing", () => {
  const raw = {
    modelVersion: "gemini-x",
    candidates: [
      {
        content: { parts: [{ text: "Acme " }, { text: "leads." }] },
        groundingMetadata: {
          webSearchQueries: ["best crm"],
          groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "capterra.com" } }, {}],
        },
      },
    ],
    usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 70 },
  };
  it("joins parts and keeps web chunks", () => {
    const out = parseGemini(raw);
    expect(out.text).toBe("Acme leads.");
    expect(out.citations).toHaveLength(1);
    expect(out.searches).toBe(1);
  });
  it("passes non-redirect URLs through untouched", async () => {
    expect(await resolveGroundingUrl({ url: "https://capterra.com/p/1", title: "Capterra" })).toEqual({ url: "https://capterra.com/p/1", title: "Capterra" });
  });
});

describe("Claude web search answers", () => {
  it("uses cited sources and falls back to search results", () => {
    const blocks = [
      { type: "server_tool_use", id: "s", name: "web_search", input: { query: "crm" } },
      {
        type: "web_search_tool_result",
        tool_use_id: "s",
        content: [{ type: "web_search_result", url: "https://a.com", title: "A", encrypted_content: "x", page_age: null }],
      },
      { type: "text", text: "Acme is a strong pick.", citations: [{ type: "web_search_result_location", url: "https://b.com", title: "B", cited_text: "…", encrypted_index: "i" }] },
    ] as unknown as BetaContentBlock[];
    expect(collectClaudeAnswer(blocks)).toEqual({ text: "Acme is a strong pick.", citations: [{ url: "https://b.com", title: "B" }] });

    const uncited = blocks.slice(0, 2).concat([{ type: "text", text: "Acme.", citations: null } as unknown as BetaContentBlock]);
    expect(collectClaudeAnswer(uncited).citations).toEqual([{ url: "https://a.com", title: "A" }]);
  });
  it("ignores a search error object", () => {
    const blocks = [{ type: "web_search_tool_result", tool_use_id: "s", content: { type: "web_search_tool_result_error", error_code: "unavailable" } }, { type: "text", text: "ok" }] as unknown as BetaContentBlock[];
    expect(collectClaudeAnswer(blocks)).toEqual({ text: "ok", citations: [] });
  });
});

describe("cost estimates", () => {
  it("adds tokens and per-request fees", () => {
    expect(estimateCost("claude", 1_000_000, 0, 0)).toBeCloseTo(4);
    expect(estimateCost("claude", 0, 1_000_000, 1)).toBeCloseTo(20.01);
  });
});
