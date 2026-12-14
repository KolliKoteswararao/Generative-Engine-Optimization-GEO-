import { describe, expect, it } from "vitest";
import { citationGaps, findThreats, healthStreak } from "@/lib/geo/analysis";
import { generateFixes, projectedScore } from "@/lib/geo/fixes/generate";
import { buildOrganizationSchema, cityFromKeyword } from "@/lib/geo/fixes/jsonld";
import { buildLlmsTxt } from "@/lib/geo/fixes/llms-txt";
import type { Brand, Competitor, ScanRun, StoredResult } from "@/lib/data/types";

const brand: Brand = {
  id: "b",
  name: "Lumora",
  domain: "lumora.io",
  industry: "CRM software",
  keywords: ["CRM software"],
  description: "CRM for small agencies.",
  aliases: [],
};
const comps: Competitor[] = [{ id: "c0", brandId: "b", name: "Northwind", domain: "northwind.com" }];

function result(p: Partial<StoredResult> & { promptId: string }): StoredResult {
  return {
    id: `${p.promptId}:${p.engine ?? "openai"}`,
    runId: "r",
    engine: "openai",
    model: "m",
    answerText: "",
    brandMentioned: false,
    brandPosition: null,
    brandCited: false,
    sentiment: 0,
    resultScore: 0,
    ranking: [],
    citations: [],
    ...p,
  };
}

function run(score: number, comp = 0): ScanRun {
  return {
    id: `run${score}`,
    brandId: "b",
    completedAt: "2026-01-01T00:00:00Z",
    score,
    shareOfVoice: 0,
    breakdown: { mention: 0, position: 0, citation: 0, sentiment: 0 },
    byEngine: { openai: score, perplexity: score, gemini: score, claude: score },
    competitorScores: { c0: comp },
    competitorMentions: { c0: 0 },
    brandMentions: 0,
    resultsTotal: 1,
    engines: ["openai", "perplexity", "gemini", "claude"],
    isMock: true,
  };
}

describe("fix payloads", () => {
  it("builds valid Organization JSON-LD, LocalBusiness for local keywords", () => {
    expect(buildOrganizationSchema(brand, [])["@type"]).toBe("Organization");
    const local = buildOrganizationSchema({ ...brand, keywords: ["dental clinic in Pune"] }, []);
    expect(local["@type"]).toBe("LocalBusiness");
    expect(local.areaServed).toBe("Pune");
    expect(cityFromKeyword("CRM software")).toBeNull();
  });

  it("writes llms.txt in the llmstxt.org layout", () => {
    const txt = buildLlmsTxt(brand, comps);
    expect(txt.startsWith("# Lumora\n\n> CRM for small agencies.")).toBe(true);
    expect(txt).toContain("## Comparisons");
    expect(txt).toContain("[Lumora vs Northwind](https://lumora.io/compare/northwind)");
  });
});

describe("analysis", () => {
  const cited = (domain: string, mentionsBrand = false) => ({
    url: `https://${domain}/x`,
    domain,
    sourceType: domain === "lumora.io" ? ("owned" as const) : ("review_site" as const),
    mentionsBrand,
    competitorId: null,
  });

  it("finds third-party sources that don't mention the brand, most cited first", () => {
    const gaps = citationGaps([
      result({ promptId: "p1", citations: [cited("g2.com"), cited("lumora.io", true)] }),
      result({ promptId: "p2", engine: "claude", citations: [cited("g2.com"), cited("capterra.com", true)] }),
    ]);
    expect(gaps.map((g) => g.domain)).toEqual(["g2.com"]);
    expect(gaps[0]?.timesCited).toBe(2);
    expect(gaps[0]?.engines.sort()).toEqual(["claude", "openai"]);
  });

  it("flags a competitor that took the brand's place", () => {
    const prev = [result({ promptId: "p1", brandMentioned: true, brandPosition: 1, ranking: [{ name: "Lumora", position: 1, isBrand: true, competitorId: null }] })];
    const now = [result({ promptId: "p1", ranking: [{ name: "Northwind", position: 1, isBrand: false, competitorId: "c0" }] })];
    const threats = findThreats(now, prev, run(40, 60), run(50, 45), comps);
    expect(threats).toHaveLength(1);
    expect(threats[0]?.takenAnswers[0]?.yourPreviousPosition).toBe(1);
    expect(threats[0]?.scoreDelta).toBe(15);
  });

  it("counts the health streak back from the latest week", () => {
    expect(healthStreak([run(30), run(40), run(39), run(45)])).toBe(3);
    expect(healthStreak([run(50), run(40), run(41)])).toBe(1);
  });
});

describe("generateFixes", () => {
  const latest = [
    result({ promptId: "p1", citations: [{ url: "https://g2.com/a", domain: "g2.com", sourceType: "review_site", mentionsBrand: false, competitorId: null }] }),
  ];
  const input = {
    brand,
    competitors: comps,
    prompts: [{ id: "p1", brandId: "b", text: "Best CRM?", intent: "best_of" as const }],
    latest,
    gaps: citationGaps(latest),
    threats: [],
  };

  it("creates schema, FAQ, llms.txt and citation-target fixes with unique keys", () => {
    const fixes = generateFixes(input);
    const types = fixes.map((f) => f.type);
    expect(types).toEqual(expect.arrayContaining(["json_ld", "faq", "llms_txt", "citation_target", "entity_consistency"]));
    expect(new Set(fixes.map((f) => f.dedupeKey)).size).toBe(fixes.length);
  });

  it("is deterministic, so regenerating never duplicates fixes", () => {
    expect(generateFixes(input).map((f) => f.id)).toEqual(generateFixes(input).map((f) => f.id));
  });

  it("emits JSON-LD that parses", () => {
    for (const f of generateFixes(input)) {
      if (f.payload.kind === "code" && f.payload.language === "html") {
        const json = f.payload.content.replace(/^<script[^>]*>\n/, "").replace(/\n<\/script>$/, "");
        expect(() => JSON.parse(json)).not.toThrow();
      }
    }
  });

  it("caps the projected score at 100", () => {
    const fixes = generateFixes(input);
    expect(projectedScore(98, fixes, new Set(fixes.map((f) => f.id)))).toBe(100);
  });
});

describe("findThreats attribution", () => {
  it("credits a lost answer to one competitor: whoever took the brand's old spot", () => {
    const comps2: Competitor[] = [...comps, { id: "c1", brandId: "b", name: "Kestrel", domain: "kestrel.com" }];
    const prev = [
      result({
        promptId: "p1",
        brandPosition: 2,
        brandMentioned: true,
        ranking: [
          { name: "Kestrel", position: 1, isBrand: false, competitorId: "c1" },
          { name: "Lumora", position: 2, isBrand: true, competitorId: null },
          { name: "Northwind", position: 3, isBrand: false, competitorId: "c0" },
        ],
      }),
    ];
    const now = [
      result({
        promptId: "p1",
        brandPosition: 3,
        brandMentioned: true,
        ranking: [
          { name: "Kestrel", position: 1, isBrand: false, competitorId: "c1" },
          { name: "Northwind", position: 2, isBrand: false, competitorId: "c0" },
          { name: "Lumora", position: 3, isBrand: true, competitorId: null },
        ],
      }),
    ];
    const threats = findThreats(now, prev, run(40, 50), run(45, 45), comps2);
    expect(threats.map((t) => t.competitorId)).toEqual(["c0"]);
    expect(threats[0]?.takenAnswers).toHaveLength(1);
  });
});
