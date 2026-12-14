import { createHmac } from "node:crypto";
import { z } from "zod";
import { safeEqualHex } from "./razorpay";
import { CheckoutError, toIso, WebhookError, type FetchLike, type PaidPlan, type PaymentProvider, type SubStatus, type WebhookEvent } from "./provider";

/**
 * Stripe Billing (USD) over the REST API, without the SDK. Checkout Sessions in
 * subscription mode; webhooks verified from the Stripe-Signature header
 * (t=timestamp, v1=HMAC-SHA256 hex of "t.rawBody") with a 5-minute tolerance.
 */

const TOLERANCE_SEC = 300;

export function stripeSignature(rawBody: string, timestamp: number, secret: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)): void {
  if (!header) throw new WebhookError("Missing signature", 401);
  const parts = header.split(",").map((p) => p.split("=") as [string, string | undefined]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const v1 = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!Number.isFinite(t) || !v1.length) throw new WebhookError("Malformed signature", 401);
  if (Math.abs(nowSec - t) > TOLERANCE_SEC) throw new WebhookError("Signature too old", 401);
  const expected = stripeSignature(rawBody, t, secret);
  if (!v1.some((sig) => safeEqualHex(expected, sig))) throw new WebhookError("Bad signature", 401);
}

const STATUS: Record<string, SubStatus> = {
  incomplete: "incomplete",
  incomplete_expired: "canceled",
  trialing: "trialing",
  active: "active",
  past_due: "past_due",
  unpaid: "halted",
  paused: "halted",
  canceled: "canceled",
};

const Item = z.object({
  price: z.object({ id: z.string(), unit_amount: z.number().nullable().optional(), currency: z.string() }),
  current_period_start: z.number().optional(),
  current_period_end: z.number().optional(),
});

const Subscription = z.object({
  id: z.string(),
  customer: z.union([z.string(), z.object({ id: z.string() })]),
  status: z.string(),
  cancel_at_period_end: z.boolean().default(false),
  metadata: z.record(z.string(), z.string()).default({}),
  // Older API versions keep the period on the subscription; newer ones on each item.
  current_period_start: z.number().optional(),
  current_period_end: z.number().optional(),
  items: z.object({ data: z.array(Item).min(1) }),
});

const Event = z.object({ id: z.string(), type: z.string(), data: z.object({ object: z.unknown() }) });

function planFor(priceId: string, metadata: Record<string, string>): PaidPlan | null {
  if (priceId === process.env.STRIPE_PRICE_PRO) return "pro";
  if (priceId === process.env.STRIPE_PRICE_AGENCY) return "agency";
  return metadata.plan === "pro" || metadata.plan === "agency" ? metadata.plan : null;
}

export function parseStripeEvent(rawBody: string, headers: Headers, secret: string, nowSec?: number): WebhookEvent {
  verifyStripeSignature(rawBody, headers.get("stripe-signature"), secret, nowSec);
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    throw new WebhookError("Body isn't JSON");
  }
  const event = Event.safeParse(json);
  if (!event.success) throw new WebhookError("Unexpected payload");
  if (!event.data.type.startsWith("customer.subscription.")) return { id: event.data.id, type: event.data.type, subscription: null };

  const sub = Subscription.safeParse(event.data.data.object);
  if (!sub.success) throw new WebhookError("Unexpected subscription shape");
  const s = sub.data;
  const item = s.items.data[0]!;
  const plan = planFor(item.price.id, s.metadata);
  const ownerId = s.metadata.owner_id;
  if (!plan || !ownerId) throw new WebhookError("Subscription has no owner or known plan");

  return {
    id: event.data.id,
    type: event.data.type,
    subscription: {
      provider: "stripe",
      providerSubscriptionId: s.id,
      providerCustomerId: typeof s.customer === "string" ? s.customer : s.customer.id,
      ownerId,
      plan,
      status: event.data.type === "customer.subscription.deleted" ? "canceled" : (STATUS[s.status] ?? "incomplete"),
      currency: "USD",
      amountMinor: item.price.unit_amount ?? 0,
      currentPeriodStart: toIso(s.current_period_start ?? item.current_period_start),
      currentPeriodEnd: toIso(s.current_period_end ?? item.current_period_end),
      cancelAtPeriodEnd: s.cancel_at_period_end,
    },
  };
}

async function stripePost(fetchImpl: FetchLike, path: string, form: Record<string, string>): Promise<unknown> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new CheckoutError("Stripe isn’t configured.");
  const res = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new CheckoutError(`Stripe returned HTTP ${res.status}`);
  return json;
}

const UrlResponse = z.object({ url: z.url() });

export function createStripe(fetchImpl: FetchLike = fetch): PaymentProvider & { createPortal(customerId: string, returnUrl: string): Promise<{ url: string }> } {
  return {
    name: "stripe",
    currency: "USD",
    isConfigured: () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET && process.env.STRIPE_PRICE_PRO && process.env.STRIPE_PRICE_AGENCY),
    async createCheckout({ ownerId, email, plan, appUrl }) {
      const price = plan === "pro" ? process.env.STRIPE_PRICE_PRO : process.env.STRIPE_PRICE_AGENCY;
      if (!price) throw new CheckoutError("Stripe isn’t configured.");
      const json = await stripePost(fetchImpl, "checkout/sessions", {
        mode: "subscription",
        "line_items[0][price]": price,
        "line_items[0][quantity]": "1",
        customer_email: email,
        client_reference_id: ownerId,
        "subscription_data[metadata][owner_id]": ownerId,
        "subscription_data[metadata][plan]": plan,
        allow_promotion_codes: "true",
        success_url: `${appUrl}/settings/billing?checkout=success`,
        cancel_url: `${appUrl}/settings/billing?checkout=canceled`,
      });
      const parsed = UrlResponse.safeParse(json);
      if (!parsed.success) throw new CheckoutError("Stripe returned no checkout URL");
      return { url: parsed.data.url };
    },
    async createPortal(customerId, returnUrl) {
      const parsed = UrlResponse.safeParse(await stripePost(fetchImpl, "billing_portal/sessions", { customer: customerId, return_url: returnUrl }));
      if (!parsed.success) throw new CheckoutError("Stripe returned no portal URL");
      return { url: parsed.data.url };
    },
    parseWebhook(rawBody, headers, now) {
      const secret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!secret) throw new WebhookError("Webhook secret not set", 401);
      return parseStripeEvent(rawBody, headers, secret, now);
    },
  };
}
