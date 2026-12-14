import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runQuickScan } from "@/lib/geo/quick-scan";
import type { ScanEvent, ScanResultEvent, ScanStartEvent } from "@/lib/geo/scan-events";

const INPUT = { brand: "Lumora", domain: "lumora.io", keyword: "CRM software" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const message = (text: string) => json({ output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 1, output_tokens: 1 } });
const extraction = (tone: number) => JSON.stringify({ recommendations: [{ name: "Zoho", is_target_brand: false }, { name: "Lumora", is_target_brand: true }], target_brand_mentioned: true, target_brand_sentiment: tone });

async function scan(): Promise<{ events: ScanEvent[]; start: ScanStartEvent; result: ScanResultEvent }> {
  const events: ScanEvent[] = [];
  for await (const e of runQuickScan(INPUT)) events.push(e);
  return { events, start: events[0] as ScanStartEvent, result: events.at(-1) as ScanResultEvent };
}

describe("live free scan with OpenAI and Gemini keys only", () => {
  beforeEach(() => {
    vi.stubEnv("GEO_ENGINE_MODE", "live");
    vi.stubEnv("OPENAI_API_KEY", "test-openai");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    for (const k of ["PERPLEXITY_API_KEY", "ANTHROPIC_API_KEY"]) vi.stubEnv(k, "");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const serve = (o: { gemini: () => Response; tone?: number }) =>
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      if (url.includes("googleapis")) return o.gemini();
      return message(JSON.parse(init.body).text ? extraction(o.tone ?? 0.5) : "I'd look at Zoho first, then Lumora.");
    });

  it("asks both, reads rankings from prose, and marks nothing as simulated", async () => {
    serve({ gemini: () => json({ candidates: [{ content: { parts: [{ text: "Zoho, then Lumora." }] } }] }), tone: -1 });
    const { start, result } = await scan();
    expect(start.engines).toEqual(["openai", "gemini"]);
    expect(start.lockedEngines).toEqual([]);
    expect(result).toMatchObject({ type: "result", isMock: false, answersTotal: 6, brandMentions: 6, brandAvgPosition: 2 });
    expect(result.breakdown.sentiment).toBe(0);
    expect(result.competitors).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain("Zoho");
  });

  it("carries on when one engine refuses", async () => {
    serve({ gemini: () => json({}, 403) });
    expect((await scan()).result).toMatchObject({ type: "result", answersTotal: 3 });
  });

  it("gives no score when every engine fails", async () => {
    vi.stubGlobal("fetch", async () => json({}, 401));
    await expect(scan()).rejects.toThrow("no engine answered");
  });

  it("uses a neutral tone, not an invented one, if the answer can't be read", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubGlobal("fetch", async (_: string, init: { body: string }) => (JSON.parse(init.body).text ? json({}, 400) : message("1. Zoho\n2. Lumora")));
    expect((await scan()).result.breakdown.sentiment).toBe(0.5);
  });
});
