import type { CitationSource } from "@/lib/data/types";

const KNOWN: [RegExp, CitationSource][] = [
  [/(^|\.)(g2|capterra|trustpilot|getapp|softwareadvice|trustradius|practo|yelp|tripadvisor)\.(com|in)$/, "review_site"],
  [/(^|\.)(reddit|quora|stackexchange|stackoverflow)\.com$/, "forum"],
  [/(^|\.)wikipedia\.org$/, "wiki"],
  [/(^|\.)(forbes|techradar|zdnet|pcmag|theverge|businessinsider|indiatimes|nytimes|lbb)\.(com|in)$/, "media"],
  [/(^|\.)(producthunt|justdial|crunchbase|alternativeto|google)\.com$/, "directory"],
  [/(^|\.)(linkedin|x|twitter|youtube|instagram|facebook)\.com$/, "social"],
];

export function classifySource(domain: string, brandDomain: string, competitorDomains: string[]): CitationSource {
  const d = domain.toLowerCase();
  const matches = (target: string) => d === target || d.endsWith(`.${target}`);
  if (matches(brandDomain)) return "owned";
  if (competitorDomains.some(matches)) return "competitor";
  return KNOWN.find(([re]) => re.test(d))?.[1] ?? "other";
}

export const SOURCE_LABEL: Record<CitationSource, string> = {
  owned: "Your site",
  competitor: "Competitor site",
  review_site: "Review site",
  directory: "Directory",
  forum: "Forum",
  media: "Media",
  wiki: "Wiki",
  social: "Social",
  other: "Other",
};
