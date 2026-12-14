import { createRng, hashString, pick, shuffle } from "../seed";
import type { Engine, EntityRef } from "../types";
import type { EngineProvider } from "./types";

/**
 * Mock engine: returns realistic, deterministic answers so the whole product
 * can be built and demoed without spending API credits. Answer text is shaped
 * like real engine output so extract.ts parses it the same way it will parse
 * live answers.
 */

const NAME_POOL = [
  "Northwind", "Pipewell", "Brightloop", "Kestrel", "Fernhill", "Quillon",
  "Tidewater", "Halcyon", "Stackyard", "Orbitly", "Marlowe", "Cobalt Labs",
  "Lanternfish", "Ridgeway", "Sundial", "Wavelength", "Copperline", "Meridian",
] as const;

const BLURBS = [
  "strong reviews for ease of setup",
  "popular with growing teams",
  "often praised for transparent pricing",
  "frequently recommended in community threads",
  "well-documented integrations",
  "a good fit if you need solid support",
  "known for a clean, fast interface",
  "a reliable choice for larger organisations",
] as const;

const THIRD_PARTY = [
  { domain: "g2.com", title: "Best {kw} — G2 reviews" },
  { domain: "reddit.com", title: "What {kw} do you actually use?" },
  { domain: "capterra.com", title: "Top {kw} compared" },
  { domain: "forbes.com", title: "The best {kw} of the year" },
  { domain: "en.wikipedia.org", title: "{kw}" },
  { domain: "techradar.com", title: "Best {kw}: tested and rated" },
  { domain: "producthunt.com", title: "{kw} launches" },
] as const;

/** Sources engines cite for local services ("dental clinic in Pune"). */
const LOCAL_SOURCES = [
  { domain: "practo.com", title: "Top-rated {kw}" },
  { domain: "justdial.com", title: "Best {kw} near you" },
  { domain: "google.com", title: "{kw} — Google reviews" },
  { domain: "reddit.com", title: "Recommendations for {kw}?" },
  { domain: "lbb.in", title: "Our favourite {kw}" },
  { domain: "timesofindia.indiatimes.com", title: "City guide: {kw}" },
] as const;

/** "dental clinic in Pune" reads as a local service. */
export function isLocalKeyword(keyword: string): boolean {
  return /\b(in|near)\s+[a-z]/i.test(keyword);
}

const MODELS: Record<Engine, string> = {
  openai: "gpt-search (mock)",
  perplexity: "sonar (mock)",
  gemini: "gemini-grounded (mock)",
  claude: "claude-web (mock)",
};

/** Competitors the mock "market" contains for a keyword. Stable per keyword. */
export function mockCompetitors(keyword: string, brand: EntityRef): EntityRef[] {
  const rng = createRng(`market:${keyword.toLowerCase()}`);
  return shuffle(rng, NAME_POOL)
    // Skip names that collide with the brand ("Halcyon" vs "Halcyon Dental").
    .filter((n) => {
      const a = n.toLowerCase().split(" ")[0] ?? "";
      const b = brand.name.toLowerCase().split(" ")[0] ?? "";
      return a !== b;
    })
    .slice(0, 6)
    .map((name) => {
      const slug = name.toLowerCase().replace(/[^a-z0-9]/g, "");
      return { name, domain: `${slug}.com`, aliases: [] };
    });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason ?? new Error("aborted"));
    }, { once: true });
  });
}

export interface MockContext {
  keyword: string;
  brand: EntityRef;
  competitors: EntityRef[];
  /** Wait like a real engine would. Off when generating demo history. */
  simulateLatency?: boolean;
  /** Varies answers between runs (e.g. the week of a historical scan). */
  seedSalt?: string;
  /** Added to the brand's baseline visibility (-0.3..0.3), to model change over time. */
  strengthBoost?: number;
}

export function createMockProvider(engine: Engine, ctx: MockContext): EngineProvider {
  // How visible this brand is overall: stable per brand so every prompt agrees.
  const base = 0.25 + ((hashString(`strength:${ctx.brand.domain}`) % 1000) / 1000) * 0.5;
  const brandStrength = Math.min(0.92, Math.max(0.05, base + (ctx.strengthBoost ?? 0)));
  const sources: readonly { domain: string; title: string }[] = isLocalKeyword(ctx.keyword) ? LOCAL_SOURCES : THIRD_PARTY;

  return {
    engine,
    model: MODELS[engine],
    async ask({ prompt, signal }) {
      // `base` decides the stable shape of the answer for this engine + prompt;
      // `rng` (salted per run) adds the small week-to-week churn real engines show.
      const base = createRng(`${engine}:${prompt}:${ctx.brand.domain}`);
      const rng = createRng(`${engine}:${prompt}:${ctx.brand.domain}:${ctx.seedSalt ?? ""}`);
      const latencyMs = Math.round(700 + rng() * 1500);
      if (ctx.simulateLatency !== false) await sleep(latencyMs, signal);

      const listed = shuffle(base, ctx.competitors).slice(0, 4 + Math.floor(base() * 2));
      if (ctx.seedSalt && rng() < 0.45) {
        const i = Math.floor(rng() * (listed.length - 1));
        [listed[i], listed[i + 1]] = [listed[i + 1] as EntityRef, listed[i] as EntityRef];
      }
      // Same roll every run, so drift in brandStrength flips inclusion only near the threshold.
      const roll = Math.min(1, Math.max(0, base() + (rng() - 0.5) * 0.12));
      const includeBrand = roll < brandStrength;
      const slotRoll = base();
      if (includeBrand) {
        // Weaker brands tend to appear lower in the list.
        const slot = Math.min(listed.length, Math.floor(slotRoll * listed.length * (1.2 - brandStrength)) + 1);
        listed.splice(slot - 1, 0, ctx.brand);
      }

      const kw = ctx.keyword;
      const lines = [
        `Here are some of the most recommended ${kw} options right now:`,
        "",
        ...listed.map((e, i) => `${i + 1}. **${e.name}** — ${pick(rng, BLURBS)}.`),
        "",
        `The right choice depends on your budget and team size. Most reviewers suggest trying the top two before deciding.`,
      ];

      const citations = shuffle(base, sources)
        .slice(0, 3 + Math.floor(base() * 3))
        .map((s) => ({
          url: `https://${s.domain}/${kw.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: s.title.replace("{kw}", kw),
        }));
      // Engines often cite the top competitor's own site, and sometimes ours.
      const top = listed[0];
      if (top && top !== ctx.brand && rng() < 0.6) citations.push({ url: `https://${top.domain}/`, title: top.name });
      if (includeBrand && rng() < brandStrength * 0.8) {
        citations.push({ url: `https://${ctx.brand.domain}/`, title: ctx.brand.name });
      }

      const text = lines.join("\n");
      const inputTokens = Math.round(prompt.length / 4) + 40;
      const outputTokens = Math.round(text.length / 4);
      return {
        engine,
        model: MODELS[engine],
        text,
        citations,
        latencyMs,
        inputTokens,
        outputTokens,
        costUsd: 0,
        isMock: true,
      };
    },
  };
}
