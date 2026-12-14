import { domainOf } from "./domain";
import type { EngineAnswer, EntityRef, ExtractedEntity, ExtractedResult } from "./types";

const LIST_ITEM = /^\s*(?:\d+[.)]|[-*•])\s+(?:\*\*)?([^*\n—–:(]+?)(?:\*\*)?\s*(?:[—–:(-]|$)/;

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function matchesEntity(candidate: string, ref: EntityRef): boolean {
  const c = norm(candidate);
  if (!c) return false;
  const names = [ref.name, ...ref.aliases, ref.domain.split(".")[0] ?? ""].map(norm).filter(Boolean);
  // "Lumora CRM" matches "Lumora"; "Halcyon" must not match "Halcyon Dental".
  return names.some((n) => c === n || c.startsWith(n));
}

export function mentionedInText(text: string, ref: EntityRef): boolean {
  const lower = text.toLowerCase();
  return [ref.name, ...ref.aliases, ref.domain].some((n) => n && lower.includes(n.toLowerCase()));
}

/**
 * Turn a raw answer into structured signals. List order gives position; any
 * other mention in the prose still counts as "mentioned" (unranked).
 */
export function extractAnswer(answer: EngineAnswer, brand: EntityRef, known: EntityRef[]): ExtractedResult {
  const citedDomains = [...new Set(answer.citations.map((c) => domainOf(c.url)).filter(Boolean))];
  const isCited = (domain: string) => citedDomains.some((d) => d === domain || d.endsWith(`.${domain}`));

  const entities: ExtractedEntity[] = [];
  for (const line of answer.text.split("\n")) {
    const m = LIST_ITEM.exec(line);
    const raw = m?.[1]?.trim();
    if (!raw || raw.length > 60) continue;
    const isBrand = matchesEntity(raw, brand);
    const ref = isBrand ? brand : known.find((k) => matchesEntity(raw, k));
    entities.push({
      name: ref?.name ?? raw,
      position: entities.length + 1,
      isBrand,
      cited: ref ? isCited(ref.domain) : false,
    });
  }

  const ranked = entities.find((e) => e.isBrand);
  const brandMentioned = Boolean(ranked) || mentionedInText(answer.text, brand);

  return {
    brandMentioned,
    brandPosition: ranked?.position ?? null,
    brandCited: isCited(brand.domain),
    // Mock heuristic. Live mode replaces this with a small extraction-model call.
    sentiment: brandMentioned ? 0.6 : 0,
    entities,
    citedDomains,
  };
}
