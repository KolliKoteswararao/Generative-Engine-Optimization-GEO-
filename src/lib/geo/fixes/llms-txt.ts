import type { Brand, Competitor } from "@/lib/data/types";
import { cityFromKeyword } from "./jsonld";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * llms.txt following the llmstxt.org layout: H1 name, blockquote summary,
 * then H2 sections of annotated links. Paths are suggestions: the fix
 * description tells the user to check each one exists.
 */
export function buildLlmsTxt(brand: Brand, competitors: Competitor[]): string {
  const url = `https://${brand.domain}`;
  const city = brand.keywords.map(cityFromKeyword).find(Boolean);
  const lines: string[] = [`# ${brand.name}`, "", `> ${brand.description}`, ""];

  if (city) {
    lines.push(
      "## About",
      `- [Services](${url}/services): treatments and prices`,
      `- [Location and hours](${url}/contact): address in ${city}, opening hours, parking`,
      `- [Reviews](${url}/reviews): what patients and customers say`,
      "",
      "## Booking",
      `- [Book an appointment](${url}/book): online booking and phone number`,
    );
  } else {
    lines.push(
      "## Product",
      `- [Features](${url}/features): what ${brand.name} does`,
      `- [Pricing](${url}/pricing): plans and what each includes`,
      `- [Docs](${url}/docs): setup guides and integrations`,
      "",
      "## Company",
      `- [About](${url}/about): who builds ${brand.name}`,
      `- [Customers](${url}/customers): case studies`,
    );
  }

  if (competitors.length) {
    lines.push("", "## Comparisons");
    for (const c of competitors.slice(0, 3)) {
      lines.push(`- [${brand.name} vs ${c.name}](${url}/compare/${slug(c.name)}): honest side-by-side`);
    }
  }
  return lines.join("\n");
}
