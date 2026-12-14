import { headers } from "next/headers";
import { AnswerAnatomy } from "@/components/marketing/answer-anatomy";
import { FixPreview } from "@/components/marketing/fix-preview";
import { Hero } from "@/components/marketing/hero";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { Pricing } from "@/components/marketing/pricing";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";

export default async function HomePage() {
  // Vercel sets this header; locally it's absent and we default to USD.
  const country = (await headers()).get("x-vercel-ip-country");
  const currency = country === "IN" ? "INR" : "USD";

  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <AnswerAnatomy />
        <HowItWorks />
        <FixPreview />
        <Pricing defaultCurrency={currency} />
      </main>
      <SiteFooter />
    </>
  );
}
