import type { Brand, CitationGap, CitationTarget } from "@/lib/data/types";

/** Gaps worth pursuing: third-party sources only, never the brand's or a competitor's own site. */
export function targetableGaps(gaps: CitationGap[]): CitationGap[] {
  return gaps.filter((g) => g.sourceType !== "owned" && g.sourceType !== "competitor");
}

function actionFor(gap: CitationGap, brand: Brand): string {
  if (gap.domain === "google.com") return `Complete your Google Business Profile, add photos, and reply to every review.`;
  switch (gap.sourceType) {
    case "review_site":
      return `Claim or create the ${brand.name} profile on ${gap.domain}, then ask 10 recent customers for a review.`;
    case "forum":
      return `Answer the thread from a real account. Say you work at ${brand.name}, and answer the question before mentioning yourself.`;
    case "media":
      return `Email the author of this roundup with a two-line case for why ${brand.name} belongs, plus one customer result.`;
    case "directory":
      return `Create or complete the ${brand.name} listing with the same name, description and links as your site.`;
    case "wiki":
      return `Wikipedia doesn't accept self-promotion. Earn coverage in independent sources first, then an editor can cite them.`;
    case "social":
      return `Post a useful answer on this channel and link back to the relevant page on ${brand.domain}.`;
    default:
      return `Contact the site owner and ask to be included, with a short reason it helps their readers.`;
  }
}

export function buildCitationTarget(gap: CitationGap, brand: Brand, totalAnswers: number): CitationTarget {
  const engines = gap.engines.length;
  return {
    domain: gap.domain,
    url: gap.sampleUrl,
    sourceType: gap.sourceType,
    reason: `Cited in ${gap.timesCited} of ${totalAnswers} answers across ${engines} engine${engines === 1 ? "" : "s"}, and it doesn't mention ${brand.name}.`,
    action: actionFor(gap, brand),
  };
}
