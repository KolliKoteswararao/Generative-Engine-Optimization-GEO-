"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { PLANS, formatPrice, type Currency } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";
import { ScanLink } from "./scan-link";

export function Pricing({ defaultCurrency }: { defaultCurrency: Currency }) {
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 border-t border-line">
      <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-[34rem]">
            <h2 id="pricing-title" className="text-[32px] leading-[1.1] font-medium tracking-[-0.03em]">
              Pricing
            </h2>
            <p className="mt-4 text-muted">Start with a free scan. Upgrade when you want weekly tracking on ChatGPT and Gemini.</p>
          </div>
          <div role="radiogroup" aria-label="Currency" className="inline-flex rounded-control border border-line bg-surface-1 p-0.5">
            {(["INR", "USD"] as const).map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={currency === c}
                onClick={() => setCurrency(c)}
                className={cn("relative h-8 px-3.5 text-[13px] transition-colors", currency === c ? "text-fg" : "text-subtle hover:text-muted")}
              >
                {currency === c && (
                  <motion.span layoutId="currency-pill" className="absolute inset-0 rounded-[4px] bg-surface-3" transition={{ duration: 0.18 }} />
                )}
                <span className="relative">{c === "INR" ? "₹ INR" : "$ USD"}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => {
            const featured = plan.tier === "pro";
            return (
              <article
                key={plan.tier}
                className={cn(
                  "flex flex-col rounded-panel border bg-surface-1 p-6",
                  featured ? "border-accent/40 shadow-[0_0_0_1px_rgb(242_181_68/0.08),0_30px_60px_-30px_rgb(242_181_68/0.18)]" : "border-line",
                )}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-medium">{plan.name}</h3>
                  {featured && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs text-accent">Recommended</span>}
                </div>
                <p className="mt-1 text-sm text-muted">{plan.summary}</p>
                <p className="mt-6 flex items-baseline gap-1.5">
                  <span className="font-mono text-[40px] leading-none font-medium tracking-[-0.04em] tabular">
                    {formatPrice(plan.price[currency], currency)}
                  </span>
                  <span className="text-sm text-subtle">{plan.price[currency] === 0 ? "forever" : "per month"}</span>
                </p>
                <ul className="mt-6 grid flex-1 content-start gap-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex gap-2.5 text-muted">
                      <Check className="mt-0.5 size-4 shrink-0 text-fg/60" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-8">
                  {plan.tier === "free" ? (
                    <ScanLink variant="secondary" size="lg" className="w-full">
                      Run free scan
                    </ScanLink>
                  ) : (
                    <Link
                      href={`/login?plan=${plan.tier}&currency=${currency}`}
                      className={buttonVariants({ variant: featured ? "primary" : "secondary", size: "lg", className: "w-full" })}
                    >
                      Start {plan.name}
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <p className="mt-6 text-xs text-subtle">
          {currency === "INR" ? "Billed in rupees through Razorpay." : "Billed in US dollars through Stripe."}
        </p>
      </div>
    </section>
  );
}
