import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { PLANS } from "./plans";
import { CheckoutError, toIso, WebhookError, type FetchLike, type PaidPlan, type PaymentProvider, type SubStatus, type WebhookEvent } from "./provider";

/**
 * Razorpay Subscriptions (INR). Checkout creates a subscription and sends the
 * buyer to its hosted short_url. Webhooks are signed with HMAC-SHA256 (hex)
 * over the raw body using the webhook secret; x-razorpay-event-id is unique
 * per event and used for idempotency.
 */

export function razorpaySignature(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

const STATUS: Record<string, SubStatus> = {
  created: "incomplete",
  authenticated: "incomplete",
  active: "active",
  pending: "past_due",
  halted: "halted",
  paused: "halted",
  cancelled: "canceled",
  completed: "canceled",
  expired: "canceled",
};

const Entity = z.object({
  id: z.string(),
  plan_id: z.string(),
  status: z.string(),
  customer_id: z.string().nullable().optional(),
  current_start: z.number().nullable().optional(),
  current_end: z.number().nullable().optional(),
  notes: z.union([z.record(z.string(), z.string()), z.array(z.unknown())]).optional(),
});

const Body = z.object({
  event: z.string(),
  payload: z.object({
    subscription: z.object({ entity: Entity }).optional(),
    payment: z.object({ entity: z.object({ amount: z.number(), currency: z.string() }) }).optional(),
  }),
});

function planFor(planId: string, notes: Record<string, string>): PaidPlan | null {
  if (planId === process.env.RAZORPAY_PLAN_PRO) return "pro";
  if (planId === process.env.RAZORPAY_PLAN_AGENCY) return "agency";
  return notes.plan === "pro" || notes.plan === "agency" ? notes.plan : null;
}

export function parseRazorpayEvent(rawBody: string, headers: Headers, secret: string): WebhookEvent {
  const signature = headers.get("x-razorpay-signature");
  if (!signature || !safeEqualHex(razorpaySignature(rawBody, secret), signature)) throw new WebhookError("Bad signature", 401);

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    throw new WebhookError("Body isn't JSON");
  }
  const body = Body.safeParse(json);
  if (!body.success) throw new WebhookError("Unexpected payload");
  const id = headers.get("x-razorpay-event-id");
  if (!id) throw new WebhookError("Missing event id");

  const sub = body.data.payload.subscription?.entity;
  if (!body.data.event.startsWith("subscription.") || !sub) return { id, type: body.data.event, subscription: null };

  const notes = Array.isArray(sub.notes) ? {} : (sub.notes ?? {});
  const plan = planFor(sub.plan_id, notes);
  const ownerId = notes.owner_id;
  if (!plan || !ownerId) throw new WebhookError("Subscription has no owner or known plan");
  const price = PLANS.find((p) => p.tier === plan)?.price.INR ?? 0;

  return {
    id,
    type: body.data.event,
    subscription: {
      provider: "razorpay",
      providerSubscriptionId: sub.id,
      providerCustomerId: sub.customer_id ?? null,
      ownerId,
      plan,
      status: STATUS[sub.status] ?? "incomplete",
      currency: "INR",
      amountMinor: body.data.payload.payment?.entity.amount ?? price * 100,
      currentPeriodStart: toIso(sub.current_start),
      currentPeriodEnd: toIso(sub.current_end),
      cancelAtPeriodEnd: false,
    },
  };
}

export function createRazorpay(fetchImpl: FetchLike = fetch): PaymentProvider {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  return {
    name: "razorpay",
    currency: "INR",
    isConfigured: () => Boolean(keyId && keySecret && process.env.RAZORPAY_WEBHOOK_SECRET && process.env.RAZORPAY_PLAN_PRO && process.env.RAZORPAY_PLAN_AGENCY),
    async createCheckout({ ownerId, plan }) {
      const planId = plan === "pro" ? process.env.RAZORPAY_PLAN_PRO : process.env.RAZORPAY_PLAN_AGENCY;
      if (!keyId || !keySecret || !planId) throw new CheckoutError("Razorpay isn’t configured.");
      const res = await fetchImpl("https://api.razorpay.com/v1/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}` },
        // 120 monthly cycles = open-ended; the buyer can cancel any time.
        body: JSON.stringify({ plan_id: planId, total_count: 120, customer_notify: 1, notes: { owner_id: ownerId, plan } }),
        signal: AbortSignal.timeout(15_000),
      });
      const json: unknown = await res.json().catch(() => null);
      const parsed = z.object({ short_url: z.url() }).safeParse(json);
      if (!res.ok || !parsed.success) throw new CheckoutError(`Razorpay returned HTTP ${res.status}`);
      return { url: parsed.data.short_url };
    },
    parseWebhook(rawBody, headers) {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret) throw new WebhookError("Webhook secret not set", 401);
      return parseRazorpayEvent(rawBody, headers, secret);
    },
  };
}
