import { describe, expect, it } from "vitest";
import { normalizeDomain } from "@/lib/geo/domain";
import { extractAnswer } from "@/lib/geo/extract";
import type { EngineAnswer } from "@/lib/geo/types";

const brand = { name: "Halcyon Dental", domain: "halcyondental.in", aliases: [] };
const rival = { name: "Halcyon", domain: "halcyon.com", aliases: [] };
const other = { name: "Kestrel", domain: "kestrel.com", aliases: [] };

function answer(text: string, urls: string[] = []): EngineAnswer {
  return { engine: "openai", model: "m", text, citations: urls.map((url) => ({ url })), latencyMs: 1, inputTokens: 1, outputTokens: 1, costUsd: 0, isMock: true };
}

describe("extractAnswer", () => {
  it("reads rank from a numbered list and detects citations", () => {
    const r = extractAnswer(answer("Options:\n1. **Kestrel** — good.\n2. **Halcyon Dental** — great.", ["https://www.halcyondental.in/"]), brand, [rival, other]);
    expect(r.brandMentioned).toBe(true);
    expect(r.brandPosition).toBe(2);
    expect(r.brandCited).toBe(true);
    expect(r.entities.map((e) => e.name)).toEqual(["Kestrel", "Halcyon Dental"]);
  });

  it("does not mistake a shorter competitor name for the brand", () => {
    const r = extractAnswer(answer("1. **Halcyon** — fine.\n2. **Kestrel** — ok."), brand, [rival, other]);
    expect(r.brandPosition).toBeNull();
    expect(r.brandMentioned).toBe(false);
    expect(r.entities[0]?.isBrand).toBe(false);
  });

  it("counts an unranked mention in prose", () => {
    const r = extractAnswer(answer("Many people also like Halcyon Dental for whitening."), brand, [other]);
    expect(r.brandMentioned).toBe(true);
    expect(r.brandPosition).toBeNull();
  });
});

describe("normalizeDomain", () => {
  it("strips protocol, www, path and port", () => {
    expect(normalizeDomain("https://www.Acme.io/pricing?x=1")).toBe("acme.io");
    expect(normalizeDomain("acme.co.uk:8080")).toBe("acme.co.uk");
  });
  it("rejects non-domains", () => {
    expect(normalizeDomain("not a site")).toBeNull();
    expect(normalizeDomain("localhost")).toBeNull();
  });
});
