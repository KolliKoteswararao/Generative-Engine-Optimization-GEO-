import type { Brand } from "@/lib/data/types";

/** Returns the city in "dental clinic in Pune", or null for non-local keywords. */
export function cityFromKeyword(keyword: string): string | null {
  const m = /\b(?:in|near)\s+([A-Za-z][A-Za-z .'-]{1,40})$/i.exec(keyword.trim());
  return m?.[1]?.trim() ?? null;
}

export function toScriptTag(data: object): string {
  // "<" as \u003c is the same JSON, but text like "</script>" can no longer end the tag on the customer's site.
  const json = JSON.stringify(data, null, 2).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

export function buildOrganizationSchema(brand: Brand, sameAs: string[]): Record<string, unknown> {
  const city = brand.keywords.map(cityFromKeyword).find(Boolean) ?? null;
  const url = `https://${brand.domain}`;
  const base: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": city ? "LocalBusiness" : "Organization",
    name: brand.name,
    url,
    logo: `${url}/logo.png`,
    description: brand.description,
  };
  if (brand.aliases.length) base.alternateName = brand.aliases;
  if (city) {
    base.address = { "@type": "PostalAddress", addressLocality: city };
    base.areaServed = city;
  } else {
    base.knowsAbout = brand.keywords;
  }
  if (sameAs.length) base.sameAs = sameAs;
  return base;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export function buildFaqSchema(items: FaqItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.question,
      acceptedAnswer: { "@type": "Answer", text: i.answer },
    })),
  };
}
