/** Single source of truth for tiers. Mirrored in SQL by plan_limits(). */
export type PlanTier = "free" | "pro" | "agency";
export type Currency = "INR" | "USD";

export interface Plan {
  tier: PlanTier;
  name: string;
  summary: string;
  price: Record<Currency, number>;
  limits: { brands: number; prompts: number; competitors: number; engines: number };
  features: string[];
}

export const PLANS: Plan[] = [
  {
    tier: "free",
    name: "Free",
    summary: "See where you stand today.",
    price: { INR: 0, USD: 0 },
    limits: { brands: 1, prompts: 3, competitors: 2, engines: 2 },
    features: ["1 instant scan", "3 tracked prompts", "Visibility score and rank", "Fix previews"],
  },
  {
    tier: "pro",
    name: "Pro",
    summary: "Track one brand every week and fix the gaps.",
    price: { INR: 2999, USD: 39 },
    limits: { brands: 1, prompts: 25, competitors: 5, engines: 2 },
    features: [
      "25 tracked prompts",
      "Weekly scans on ChatGPT and Gemini",
      "5 named competitors",
      "Citation gap report",
      "1-click JSON-LD, llms.txt and citation targets",
    ],
  },
  {
    tier: "agency",
    name: "Agency",
    summary: "Run GEO for several clients.",
    price: { INR: 7999, USD: 99 },
    limits: { brands: 5, prompts: 100, competitors: 10, engines: 2 },
    features: [
      "5 brands, 100 tracked prompts",
      "Everything in Pro",
      "White-label PDF reports",
      "Shareable audit links",
    ],
  },
];

export function formatPrice(amount: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}
