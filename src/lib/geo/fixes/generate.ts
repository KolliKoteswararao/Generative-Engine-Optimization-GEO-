import type { Brand, CitationGap, Competitor, Fix, StoredResult, Threat, TrackedPrompt } from "@/lib/data/types";
import { buildCitationTarget, targetableGaps } from "./citation-targets";
import { buildFaqSchema, buildOrganizationSchema, toScriptTag } from "./jsonld";
import { buildLlmsTxt } from "./llms-txt";

export interface FixInput {
  brand: Brand;
  competitors: Competitor[];
  prompts: TrackedPrompt[];
  /** Results of the latest scan run. */
  latest: StoredResult[];
  gaps: CitationGap[];
  threats: Threat[];
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Turns one scan into a ranked list of concrete fixes. Deterministic: the
 * same scan always yields the same fixes and dedupe keys, so re-generation
 * never duplicates work the user already marked done.
 */
export function generateFixes({ brand, competitors, prompts, latest, gaps, threats }: FixInput): Fix[] {
  const fixes: Fix[] = [];
  const total = latest.length || 1;
  const add = (f: Omit<Fix, "id" | "brandId">) => fixes.push({ ...f, id: `${brand.id}:${f.dedupeKey}`, brandId: brand.id });

  const reviewProfiles = gaps
    .filter((g) => g.sourceType === "review_site" || g.sourceType === "directory")
    .slice(0, 2)
    .map((g) => `https://${g.domain}/`);

  add({
    type: "json_ld",
    title: "Add Organization schema to your homepage",
    description:
      "Gives every engine one unambiguous description of who you are. Paste it into the <head> of your homepage, then replace the sameAs links with your real profile URLs.",
    payload: {
      kind: "code",
      language: "html",
      filename: "index.html <head>",
      content: toScriptTag(buildOrganizationSchema(brand, reviewProfiles)),
    },
    impact: 4,
    effort: "low",
    projectedLift: 4,
    dedupeKey: "json_ld:organization",
  });

  // FAQ schema for the questions where the brand was never named.
  const missed = prompts.filter((p) => latest.filter((r) => r.promptId === p.id).every((r) => !r.brandMentioned)).slice(0, 4);
  if (missed.length) {
    add({
      type: "faq",
      title: `Answer ${missed.length} buyer question${missed.length === 1 ? "" : "s"} you're missing from`,
      description:
        "No engine named you for these questions. Publish an FAQ that answers them directly, with this FAQPage schema. The answers are drafts: rewrite them in your own words before publishing.",
      payload: {
        kind: "code",
        language: "html",
        filename: "faq page <head>",
        content: toScriptTag(
          buildFaqSchema(
            missed.map((p) => ({
              question: p.text,
              answer: `${brand.name}: ${brand.description} [Add one specific reason, a number or a customer result.]`,
            })),
          ),
        ),
      },
      impact: 3,
      effort: "medium",
      projectedLift: clamp(missed.length + 1, 2, 5),
      dedupeKey: `faq:${missed.map((p) => p.id).join(",")}`,
    });
  }

  add({
    type: "llms_txt",
    title: "Publish an llms.txt file",
    description: `A plain summary of ${brand.name} that AI crawlers can read in one request. Save it at https://${brand.domain}/llms.txt and check that every link in it exists.`,
    payload: { kind: "code", language: "markdown", filename: "/llms.txt", content: buildLlmsTxt(brand, competitors) },
    impact: 2,
    effort: "low",
    projectedLift: 2,
    dedupeKey: "llms_txt:root",
  });

  for (const gap of targetableGaps(gaps).slice(0, 5)) {
    const target = buildCitationTarget(gap, brand, total);
    const share = gap.timesCited / total;
    add({
      type: "citation_target",
      title: `Get mentioned on ${gap.domain}`,
      description: target.reason,
      payload: { kind: "target", target },
      impact: clamp(Math.round(share * 10) + 1, 1, 5) as Fix["impact"],
      effort: gap.sourceType === "media" || gap.sourceType === "wiki" ? "high" : "medium",
      projectedLift: clamp(Math.round(share * 8) + 1, 1, 5),
      dedupeKey: `citation_target:${gap.domain}`,
    });
  }

  const byId = new Map(competitors.map((c) => [c.id, c]));
  for (const threat of threats.slice(0, 2)) {
    const rival = byId.get(threat.competitorId);
    if (!rival) continue;
    add({
      type: "content_gap",
      title: `Publish a “${brand.name} vs ${rival.name}” page`,
      description: `${rival.name} took ${threat.takenAnswers.length} answer${threat.takenAnswers.length === 1 ? "" : "s"} from you this week. Engines lean on comparison pages when buyers weigh two options.`,
      payload: {
        kind: "brief",
        outline: [
          `Title: ${brand.name} vs ${rival.name}: which is right for you?`,
          "Open with a one-paragraph verdict: who each option suits best.",
          "A comparison table: price, setup time, key features, support.",
          `Where ${rival.name} is stronger. Engines trust pages that admit trade-offs.`,
          `Two short customer quotes from people who switched to ${brand.name}.`,
          "Link it from your pricing page and llms.txt.",
        ],
      },
      impact: 3,
      effort: "medium",
      projectedLift: 3,
      dedupeKey: `content_gap:vs:${rival.id}`,
    });
  }

  const citedRate = latest.filter((r) => r.brandCited).length / total;
  if (citedRate < 0.25) {
    add({
      type: "entity_consistency",
      title: "Use the same name and description everywhere",
      description: `Engines cited ${brand.domain} in only ${Math.round(citedRate * 100)}% of answers. Make your name, one-line description and category identical on your site, LinkedIn, review sites and directories.`,
      payload: {
        kind: "code",
        language: "text",
        filename: "copy everywhere",
        content: `Name: ${brand.name}\nOne-liner: ${brand.description}\nCategory: ${brand.industry}\nWebsite: https://${brand.domain}`,
      },
      impact: 2,
      effort: "low",
      projectedLift: 2,
      dedupeKey: "entity_consistency:core",
    });
  }

  return fixes.sort((a, b) => b.projectedLift / effortCost(b) - a.projectedLift / effortCost(a));
}

function effortCost(f: Fix) {
  return f.effort === "low" ? 1 : f.effort === "medium" ? 2 : 3;
}

export function projectedScore(score: number, fixes: Fix[], fixedIds: Set<string>): number {
  const lift = fixes.filter((f) => fixedIds.has(f.id)).reduce((a, f) => a + f.projectedLift, 0);
  return Math.min(100, score + lift);
}
