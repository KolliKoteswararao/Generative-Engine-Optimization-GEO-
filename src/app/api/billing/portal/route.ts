import { NextResponse } from "next/server";
import { stripe } from "@/lib/billing/providers";
import { rateLimit } from "@/lib/rate-limit";
import { crossSiteError, isSameOrigin } from "@/lib/security/request";
import { appUrl } from "@/lib/supabase/env";
import { createClient, getUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Stripe customer portal for card, invoices and cancellation. Razorpay buyers manage from their emails. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return crossSiteError();
  const user = await getUser();
  const db = await createClient();
  if (!user || !db) return NextResponse.redirect(`${appUrl()}/login?next=/settings/billing`, 303);
  if (!(await rateLimit(`portal:${user.id}`, 20, 60 * 60 * 1000)).ok) return NextResponse.redirect(`${appUrl()}/settings/billing?checkout=failed`, 303);
  const { data } = await db
    .from("subscriptions")
    .select("provider_customer_id")
    .eq("provider", "stripe")
    .not("provider_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.provider_customer_id || !stripe.isConfigured()) return NextResponse.redirect(`${appUrl()}/settings/billing?checkout=unavailable`, 303);
  try {
    const { url } = await stripe.createPortal(String(data.provider_customer_id), `${appUrl()}/settings/billing`);
    return NextResponse.redirect(url, 303);
  } catch {
    return NextResponse.redirect(`${appUrl()}/settings/billing?checkout=failed`, 303);
  }
}
