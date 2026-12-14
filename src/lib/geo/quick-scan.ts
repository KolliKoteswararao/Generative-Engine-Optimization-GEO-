import "server-only";
import { extractAnswer } from "./extract";
import { extractLive } from "./extract-llm";
import { buildStarterPrompts } from "./prompts";
import { availableEngines, engineMode, getProvider } from "./providers";
import { mockCompetitors } from "./providers/mock";
import type { CompetitorSummary, ScanEvent } from "./scan-events";
import { aggregateScore, scoreBand, type ResultSignals } from "./score";
import { ACTIVE_ENGINES, ENGINE_LABEL, type Engine, type EntityRef, type ExtractedResult } from "./types";

export interface QuickScanInput {
  brand: string;
  domain: string;
  keyword: string;
}

/** What the server keeps after a free scan (never sent to the visitor: names are unmasked). */
export interface QuickScanRecord {
  scanId: string;
  prompts: string[];
  score: number;
  isMock: boolean;
  competitors: { name: string; domain: string | null; score: number; mentions: number }[];
}

export interface QuickScanOptions {
  signal?: AbortSignal;
  scanId?: string;
  onComplete?: (record: QuickScanRecord) => Promise<void> | void;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function maskName(name: string): string {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  return name
    .split(" ")
    .map((w) =>
      Array.from(w, (_, i) => {
        const ch = letters[Math.floor(Math.random() * letters.length)] ?? "x";
        return i === 0 ? ch.toUpperCase() : ch;
      }).join(""),
    )
    .join(" ");
}

export async function* runQuickScan(input: QuickScanInput, options: QuickScanOptions = {}): AsyncGenerator<ScanEvent> {
  const { signal } = options;
  const isMock = engineMode() === "mock";
  const brand: EntityRef = { name: input.brand, domain: input.domain, aliases: [] };
  // In live mode competitors are discovered from the answers; the mock market seeds them.
  const competitors = isMock ? mockCompetitors(input.keyword, brand) : [];
  const engines = availableEngines(ACTIVE_ENGINES);
  if (!engines.length) throw new Error("no engine key is set");
  const prompts = buildStarterPrompts(input.keyword);
  const scanId = options.scanId ?? crypto.randomUUID();

  yield {
    type: "start",
    scanId,
    brand: brand.name,
    domain: brand.domain,
    prompts,
    engines,
    lockedEngines: [],
    isMock,
  };

  yield { type: "step", id: "prompts", label: "Writing the questions your buyers ask", status: "running" };
  if (isMock) await pause(900);
  yield { type: "step", id: "prompts", label: `Wrote ${prompts.length} buyer questions`, status: "done" };

  // Stable ids for every entity we see, so the client can plot them.
  const ids = new Map<string, string>([[brand.name, "brand"]]);
  const idFor = (name: string) => {
    let id = ids.get(name);
    if (!id) {
      id = `c${ids.size - 1}`;
      ids.set(name, id);
    }
    return id;
  };

  const results: ExtractedResult[] = [];
  const ctx = { keyword: input.keyword, brand, competitors };

  for (const [promptIndex, prompt] of prompts.entries()) {
    yield { type: "step", id: `p${promptIndex}`, label: `Asking ${engines.map((e) => ENGINE_LABEL[e]).join(" and ")}`, status: "running" };

    // Ask engines in parallel; report each as soon as it answers.
    const pending = new Map(
      engines.map((engine) => {
        // Live: reuse names already seen, so "Zoho" and "Zoho CRM" don't become two rivals.
        const known = isMock ? competitors : [...ids.keys()].filter((n) => n !== brand.name).map((name) => ({ name, domain: "", aliases: [] }));
        const p = getProvider(engine, ctx)
          .ask({ prompt, signal })
          .then(async (answer) => ({ engine, answer, extracted: isMock ? extractAnswer(answer, brand, known) : await extractLive(answer, brand, known) }))
          .catch((err: unknown) => {
            // One engine failing shouldn't lose the other's answers.
            console.error("[public-scan]", err instanceof Error ? err.message : "engine failed");
            return { engine, answer: null, extracted: null };
          });
        return [engine, p] as const;
      }),
    );
    while (pending.size > 0) {
      const { engine, answer, extracted } = await Promise.race(pending.values());
      pending.delete(engine);
      if (!answer || !extracted) continue;
      results.push(extracted);
      yield {
        type: "answer",
        engine,
        promptIndex,
        brandMentioned: extracted.brandMentioned,
        brandPosition: extracted.brandPosition,
        brandCited: extracted.brandCited,
        ranking: extracted.entities.map((e) => ({ id: e.isBrand ? "brand" : idFor(e.name), position: e.position })),
        citationCount: answer.citations.length,
        latencyMs: answer.latencyMs,
      };
    }
    yield { type: "step", id: `p${promptIndex}`, label: `Question ${promptIndex + 1} done`, status: "done" };
  }

  if (!results.length) throw new Error("no engine answered");

  yield { type: "step", id: "score", label: "Scoring mentions, rank and citations", status: "running" };
  if (isMock) await pause(700);

  const brandSignals: ResultSignals[] = results.map((r) => ({
    mentioned: r.brandMentioned,
    position: r.brandPosition,
    cited: r.brandCited,
    sentiment: r.sentiment,
  }));
  const { score, breakdown } = aggregateScore(brandSignals);

  // Score each competitor with the same formula.
  const competitorNames = [...ids.keys()].filter((n) => n !== brand.name);
  const summaries: CompetitorSummary[] = competitorNames.map((name) => {
    const signals: ResultSignals[] = results.map((r) => {
      const e = r.entities.find((x) => x.name === name);
      return { mentioned: Boolean(e), position: e?.position ?? null, cited: e?.cited ?? false, sentiment: e ? 0.6 : 0 };
    });
    const positions = results.flatMap((r) => r.entities.filter((x) => x.name === name).map((x) => x.position));
    return {
      id: idFor(name),
      maskedName: maskName(name),
      score: aggregateScore(signals).score,
      mentions: positions.length,
      avgPosition: positions.length ? positions.reduce((a, b) => a + b, 0) / positions.length : null,
    };
  });
  summaries.sort((a, b) => b.score - a.score);

  const brandMentions = results.filter((r) => r.brandMentioned).length;
  const totalMentions = brandMentions + summaries.reduce((a, c) => a + c.mentions, 0);
  const brandPositions = results.map((r) => r.brandPosition).filter((p): p is number => p !== null);

  await options.onComplete?.({
    scanId,
    prompts,
    score,
    isMock,
    competitors: competitorNames
      .map((name) => {
        const sum = summaries.find((x) => x.id === idFor(name));
        return { name, domain: competitors.find((c) => c.name === name)?.domain ?? null, score: sum?.score ?? 0, mentions: sum?.mentions ?? 0 };
      })
      .sort((a, b) => b.score - a.score),
  });

  yield { type: "step", id: "score", label: "Scored your visibility", status: "done" };
  yield {
    type: "result",
    scanId,
    score,
    band: scoreBand(score),
    breakdown,
    shareOfVoice: totalMentions ? Math.round((brandMentions / totalMentions) * 100) : 0,
    answersTotal: results.length,
    brandMentions,
    brandAvgPosition: brandPositions.length ? brandPositions.reduce((a, b) => a + b, 0) / brandPositions.length : null,
    competitors: summaries,
    isMock,
  };
}
