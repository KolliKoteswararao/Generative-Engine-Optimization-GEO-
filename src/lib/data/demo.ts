import { extractAnswer } from "@/lib/geo/extract";
import { buildResult, summarizeRun, toStoredCitations } from "@/lib/geo/pipeline";
import { createMockProvider, mockCompetitors } from "@/lib/geo/providers/mock";
import { createRng, hashString } from "@/lib/geo/seed";
import { ACTIVE_ENGINES, type EntityRef } from "@/lib/geo/types";
import type { Brand, Competitor, PromptIntent, ScanRun, StoredResult, TrackedPrompt } from "./types";

/**
 * Demo workspace: two brands with 8 weeks of weekly scans, produced by the
 * real pipeline (mock engine -> extract -> score). Always available, signed in or not,
 * at /brands/lumora and /brands/halcyon-dental.
 */

interface BrandSeed {
  brand: Brand;
  prompts: [string, PromptIntent][];
  /** Visibility drift over the 8 weeks, oldest first. */
  drift: number[];
}

const SEEDS: BrandSeed[] = [
  {
    brand: {
      id: "lumora",
      name: "Lumora",
      domain: "lumora.io",
      industry: "CRM software",
      keywords: ["CRM software", "CRM for agencies"],
      description: "CRM for small agencies and client-services teams, set up in under an hour.",
      aliases: ["Lumora CRM"],
    },
    prompts: [
      ["What is the best CRM software?", "best_of"],
      ["Which CRM do small agencies recommend?", "discovery"],
      ["What are good alternatives to the big CRM platforms?", "alternatives"],
      ["Best CRM for a 10-person client-services team", "best_of"],
      ["Which CRM is easiest to set up?", "discovery"],
      ["Affordable CRM with client portals", "discovery"],
      ["Compare the top CRM tools for agencies", "comparison"],
      ["How do I choose a CRM for my agency?", "how_to"],
    ],
    drift: [-0.14, -0.12, -0.1, -0.06, -0.07, -0.03, 0.0, -0.04],
  },
  {
    brand: {
      id: "halcyon-dental",
      name: "Halcyon Dental",
      domain: "halcyondental.in",
      industry: "Dental clinic",
      keywords: ["dental clinic in Pune"],
      description: "Family and cosmetic dental clinic in Pune, open seven days a week.",
      aliases: ["Halcyon Dental Clinic"],
    },
    prompts: [
      ["What is the best dental clinic in Pune?", "local"],
      ["Which dentist in Pune do people recommend?", "local"],
      ["Best clinic for teeth whitening in Pune", "local"],
      ["Affordable root canal treatment in Pune", "local"],
      ["Dental clinic in Pune open on Sunday", "local"],
      ["Who does the best dental implants in Pune?", "local"],
    ],
    drift: [0.12, 0.1, 0.13, 0.11, 0.14, 0.15, 0.17, 0.2],
  },
];

const WEEKS = 8;

export interface BrandWorld {
  brand: Brand;
  competitors: Competitor[];
  prompts: TrackedPrompt[];
  runs: ScanRun[];
  results: Map<string, StoredResult[]>;
}

function weekStart(weeksAgo: number): Date {
  const d = new Date();
  d.setUTCHours(3, 0, 0, 0);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7) - weeksAgo * 7); // Monday 03:00 UTC
  return d;
}

async function buildWorld(seed: BrandSeed): Promise<BrandWorld> {
  const { brand } = seed;
  const keyword = brand.keywords[0] ?? brand.industry;
  const brandRef: EntityRef = { name: brand.name, domain: brand.domain, aliases: brand.aliases };
  const compRefs = mockCompetitors(keyword, brandRef);
  const competitors: Competitor[] = compRefs.map((c, i) => ({ id: `${brand.id}-c${i}`, brandId: brand.id, name: c.name, domain: c.domain }));
  const prompts: TrackedPrompt[] = seed.prompts.map(([text, intent], i) => ({ id: `${brand.id}-p${i}`, brandId: brand.id, text, intent }));

  const runs: ScanRun[] = [];
  const results = new Map<string, StoredResult[]>();

  for (let w = 0; w < WEEKS; w++) {
    const runId = `${brand.id}-run${w}`;
    const ctx = {
      keyword,
      brand: brandRef,
      competitors: compRefs,
      simulateLatency: false,
      seedSalt: `week${w}`,
      strengthBoost: seed.drift[w] ?? 0,
    };
    const runResults: StoredResult[] = [];
    // Whether a third-party page mentions the brand is a property of that page, stable across weeks.
    const citeCtx = {
      brandDomain: brand.domain,
      competitors,
      mentionsBrand: (_url: string, domain: string) => hashString(`${domain}:${brand.domain}`) % 100 < 30,
    };

    for (const prompt of prompts) {
      for (const engine of ACTIVE_ENGINES) {
        const answer = await createMockProvider(engine, ctx).ask({ prompt: prompt.text });
        runResults.push(
          buildResult({
            id: `${runId}:${prompt.id}:${engine}`,
            runId,
            promptId: prompt.id,
            engine,
            model: answer.model,
            answerText: answer.text,
            extracted: extractAnswer(answer, brandRef, compRefs),
            citations: toStoredCitations(answer.citations, citeCtx),
            competitors,
          }),
        );
      }
    }

    const summary = summarizeRun(runResults, competitors);

    const completed = weekStart(WEEKS - 1 - w);
    const jitter = createRng(runId)();
    completed.setUTCMinutes(Math.round(jitter * 40));

    runs.push({
      id: runId,
      brandId: brand.id,
      completedAt: completed.toISOString(),
      ...summary,
      engines: [...ACTIVE_ENGINES],
      isMock: true,
    });
    results.set(runId, runResults);
  }

  return { brand, competitors, prompts, runs, results };
}

let cache: Promise<BrandWorld[]> | null = null;

export function demoWorlds(): Promise<BrandWorld[]> {
  cache ??= Promise.all(SEEDS.map(buildWorld));
  return cache;
}
