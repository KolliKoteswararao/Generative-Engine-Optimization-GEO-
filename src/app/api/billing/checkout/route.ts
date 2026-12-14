import { NextResponse } from "next/server";
import { z } from "zod";
import { CheckoutError } from "@/lib/billing/provider";
import { currencyFromHeaders, providerFor } from "@/lib/billing/providers";
import { rateLimit } from "@/lib/rate-limit";
import { crossSiteError, isSameOrigin } from "@/lib/security/request";
import { appUrl } from "@/lib/supabase/env";
import { getUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

const Form = z.object({ plan: z.enum(["pro", "agency"]), currency: z.enum(["INR", "USD"]).optional() });

/** Form POST from the billing page: create a hosted checkout and send the buyer there. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return crossSiteError();
  const back = (reason: string) => NextResponse.redirect(`${appUrl()}/settings/billing?checkout=${reason}`, 303);
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/login?next=/settings/billing`, 303);

  if (!(await rateLimit(`checkout:${user.id}`, 10, 60 * 60 * 1000)).ok) return back("failed");

  const form = await request.formData().catch(() => null);
  const parsed = Form.safeParse({ plan: form?.get("plan"), currency: form?.get("currency") || undefined });
  if (!parsed.success) return back("invalid");

  const provider = providerFor(parsed.data.currency ?? currencyFromHeaders(request.headers));
  if (!provider.isConfigured()) return back("unavailable");
  try {
    const { url } = await provider.createCheckout({ ownerId: user.id, email: user.email, plan: parsed.data.plan, appUrl: appUrl() });
    return NextResponse.redirect(url, 303);
  } catch (err) {
    console.error(`[billing] ${provider.name} checkout failed:`, err instanceof CheckoutError ? err.message : "unknown error");
    return back("failed");
  }
}
