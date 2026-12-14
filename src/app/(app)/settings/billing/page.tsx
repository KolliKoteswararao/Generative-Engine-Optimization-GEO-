import { Check } from "lucide-react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Panel } from "@/components/dashboard/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatPrice, PLANS, type Currency } from "@/lib/billing/plans";
import { currencyFromHeaders } from "@/lib/billing/providers";
import { getWorkspace } from "@/lib/data/repo";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Billing — GEO Radar" };

const NOTICE: Record<string, { tone: "ok" | "error"; text: string }> = {
  success: { tone: "ok", text: "Payment received. Your plan updates as soon as the payment provider confirms it, usually within a minute." },
  canceled: { tone: "error", text: "Checkout was canceled. You haven’t been charged." },
  failed: { tone: "error", text: "We couldn’t start checkout. Try again in a minute." },
  unavailable: { tone: "error", text: "Payments in this currency aren’t set up on this server yet. Try the other currency." },
  invalid: { tone: "error", text: "Choose a plan to continue." },
};

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  trialing: "Trial",
  past_due: "Payment due",
  halted: "Paused after failed payments",
  canceled: "Canceled",
  incomplete: "Waiting for payment",
};

export default async function BillingPage({ searchParams }: PageProps<"/settings/billing">) {
  const ws = await getWorkspace();
  if (!ws.user) redirect("/login?next=/settings/billing");
  const params = await searchParams;
  const currency: Currency = params.currency === "INR" || params.currency === "USD" ? params.currency : currencyFromHeaders(await headers());
  const notice = typeof params.checkout === "string" ? NOTICE[params.checkout] : undefined;

  const db = await createClient();
  const { data: sub } = (await db
    ?.from("subscriptions")
    .select("provider, plan, status, current_period_end, cancel_at_period_end")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()) ?? { data: null };

  return (
    <div className="mx-auto max-w-[1000px] px-4 pt-8 pb-16 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-[-0.03em]">Billing</h1>
          <p className="mt-1 text-sm text-muted">
            You’re on the {PLANS.find((p) => p.tier === ws.plan)?.name ?? "Free"} plan
            {sub ? `. Subscription: ${STATUS_LABEL[String(sub.status)] ?? String(sub.status)}` : ""}
            {sub?.current_period_end ? `, renews ${new Date(String(sub.current_period_end)).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
            {sub?.cancel_at_period_end ? " (cancels at period end)" : ""}.
          </p>
        </div>
        <nav aria-label="Currency" className="flex rounded-control border border-line p-0.5 text-[13px]">
          {(["INR", "USD"] as const).map((c) => (
            <Link
              key={c}
              href={`/settings/billing?currency=${c}`}
              aria-current={c === currency ? "true" : undefined}
              className={cn("rounded-[5px] px-3 py-1", c === currency ? "bg-surface-3 text-fg" : "text-muted hover:text-fg")}
            >
              {c === "INR" ? "₹ INR" : "$ USD"}
            </Link>
          ))}
        </nav>
      </div>

      {notice && (
        <p role={notice.tone === "error" ? "alert" : "status"} className={cn("mt-5 rounded-control border px-3 py-2.5 text-sm", notice.tone === "ok" ? "border-positive/30 bg-positive/5" : "border-danger/30 bg-danger/5")}>
          {notice.text}
        </p>
      )}

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {PLANS.map((plan) => {
          const current = plan.tier === ws.plan;
          return (
            <Panel key={plan.tier} className={cn("flex flex-col p-5", current && "border-line-strong")}>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-medium">{plan.name}</h2>
                {current && <span className="rounded-full border border-line px-2 text-[11px] text-muted">Current plan</span>}
              </div>
              <p className="mt-3 flex items-baseline gap-1.5">
                <span className="font-mono text-[32px] leading-none font-medium tracking-[-0.03em] tabular">{formatPrice(plan.price[currency], currency)}</span>
                <span className="text-sm text-subtle">{plan.price[currency] ? "per month" : "forever"}</span>
              </p>
              <ul className="mt-5 grid flex-1 content-start gap-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2 text-muted">
                    <Check className="mt-0.5 size-4 shrink-0 text-fg/60" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                {plan.tier !== "free" && !current && (
                  <form action="/api/billing/checkout" method="post">
                    <input type="hidden" name="plan" value={plan.tier} />
                    <input type="hidden" name="currency" value={currency} />
                    <Button type="submit" variant={plan.tier === "pro" ? "primary" : "secondary"} className="w-full">
                      Upgrade to {plan.name}
                    </Button>
                  </form>
                )}
                {current && sub?.provider === "stripe" && (
                  <form action="/api/billing/portal" method="post">
                    <Button type="submit" variant="secondary" className="w-full">
                      Manage subscription
                    </Button>
                  </form>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-subtle">
        {currency === "INR" ? "Billed monthly in rupees through Razorpay. Cancel from the link in your Razorpay emails." : "Billed monthly in US dollars through Stripe. Cancel any time from Manage subscription."}
      </p>
    </div>
  );
}
