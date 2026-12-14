import { describe, expect, it } from "vitest";
import type { SubscriptionUpdate, WebhookEvent } from "@/lib/billing/provider";
import { WebhookError } from "@/lib/billing/provider";
import { parseRazorpayEvent, razorpaySignature } from "@/lib/billing/razorpay";
import { parseStripeEvent, stripeSignature, verifyStripeSignature } from "@/lib/billing/stripe";
import { applyWebhook, type WebhookStore } from "@/lib/billing/webhook";

const OWNER = "7f0c8a2e-1b6d-4a8e-9a3e-2b4f6c8d0e1f";

describe("razorpay webhooks", () => {
  const secret = "rzp_test_secret";
  const body = JSON.stringify({
    event: "subscription.activated",
    payload: {
      subscription: {
        entity: { id: "sub_123", plan_id: "plan_other", status: "active", customer_id: "cust_1", current_start: 1_780_000_000, current_end: 1_782_592_000, notes: { owner_id: OWNER, plan: "pro" } },
      },
      payment: { entity: { amount: 299_900, currency: "INR" } },
    },
  });
  const headers = (sig: string, id = "evt_1") => new Headers({ "x-razorpay-signature": sig, "x-razorpay-event-id": id });

  it("accepts a correctly signed event and maps it to a subscription", () => {
    const ev = parseRazorpayEvent(body, headers(razorpaySignature(body, secret)), secret);
    expect(ev.id).toBe("evt_1");
    expect(ev.subscription).toMatchObject({ provider: "razorpay", providerSubscriptionId: "sub_123", ownerId: OWNER, plan: "pro", status: "active", currency: "INR", amountMinor: 299_900 });
    expect(ev.subscription?.currentPeriodEnd).toBe(new Date(1_782_592_000_000).toISOString());
  });

  it("rejects a bad signature, a signature over a different body, and a missing one", () => {
    expect(() => parseRazorpayEvent(body, headers("deadbeef"), secret)).toThrow(WebhookError);
    expect(() => parseRazorpayEvent(`${body} `, headers(razorpaySignature(body, secret)), secret)).toThrow(/signature/i);
    expect(() => parseRazorpayEvent(body, new Headers({ "x-razorpay-event-id": "e" }), secret)).toThrow(/signature/i);
  });

  it("acknowledges non-subscription events without a subscription", () => {
    const other = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { amount: 100, currency: "INR" } } } });
    expect(parseRazorpayEvent(other, headers(razorpaySignature(other, secret), "evt_2"), secret).subscription).toBeNull();
  });

  it("maps cancelled and halted statuses", () => {
    for (const [status, expected] of [["cancelled", "canceled"], ["halted", "halted"], ["pending", "past_due"]] as const) {
      const b = body.replace('"status":"active"', `"status":"${status}"`);
      expect(parseRazorpayEvent(b, headers(razorpaySignature(b, secret)), secret).subscription?.status).toBe(expected);
    }
  });
});

describe("stripe webhooks", () => {
  const secret = "whsec_test";
  const now = 1_790_000_000;
  const subscription = {
    id: "sub_abc",
    customer: "cus_1",
    status: "active",
    cancel_at_period_end: true,
    metadata: { owner_id: OWNER, plan: "agency" },
    items: { data: [{ price: { id: "price_x", unit_amount: 9900, currency: "usd" }, current_period_start: now - 100, current_period_end: now + 2_592_000 }] },
  };
  const body = JSON.stringify({ id: "evt_s1", type: "customer.subscription.updated", data: { object: subscription } });
  const header = (t: number, b = body) => `t=${t},v1=${stripeSignature(b, t, secret)}`;

  it("verifies the signature within the 5-minute tolerance", () => {
    expect(() => verifyStripeSignature(body, header(now), secret, now)).not.toThrow();
    expect(() => verifyStripeSignature(body, header(now - 301), secret, now)).toThrow(/too old/);
    expect(() => verifyStripeSignature(body, `t=${now},v1=00`, secret, now)).toThrow(/Bad signature/);
    expect(() => verifyStripeSignature(body, null, secret, now)).toThrow(WebhookError);
  });

  it("accepts any matching v1 when several are present (secret rotation)", () => {
    const h = `t=${now},v1=${"0".repeat(64)},v1=${stripeSignature(body, now, secret)}`;
    expect(() => verifyStripeSignature(body, h, secret, now)).not.toThrow();
  });

  it("reads item-level billing periods and cancel_at_period_end", () => {
    const ev = parseStripeEvent(body, new Headers({ "stripe-signature": header(now) }), secret, now);
    expect(ev.subscription).toMatchObject({ provider: "stripe", plan: "agency", status: "active", currency: "USD", amountMinor: 9900, cancelAtPeriodEnd: true, providerCustomerId: "cus_1" });
    expect(ev.subscription?.currentPeriodEnd).toBe(new Date((now + 2_592_000) * 1000).toISOString());
  });

  it("treats subscription.deleted as canceled whatever the status field says", () => {
    const b = JSON.stringify({ id: "evt_s2", type: "customer.subscription.deleted", data: { object: subscription } });
    expect(parseStripeEvent(b, new Headers({ "stripe-signature": header(now, b) }), secret, now).subscription?.status).toBe("canceled");
  });

  it("rejects a subscription with no owner", () => {
    const b = JSON.stringify({ id: "evt_s3", type: "customer.subscription.created", data: { object: { ...subscription, metadata: {} } } });
    expect(() => parseStripeEvent(b, new Headers({ "stripe-signature": header(now, b) }), secret, now)).toThrow(/owner/);
  });
});

describe("webhook idempotency", () => {
  function memoryStore() {
    const events = new Map<string, { processed: boolean; error: string | null }>();
    const subs = new Map<string, SubscriptionUpdate>();
    let failNext = false;
    const store: WebhookStore = {
      async begin(provider, ev) {
        const key = `${provider}:${ev.id}`;
        const seen = events.get(key);
        if (seen?.processed && !seen.error) return "done";
        events.set(key, { processed: false, error: null });
        return "new";
      },
      async upsertSubscription(s) {
        if (failNext) {
          failNext = false;
          throw new Error("db down");
        }
        subs.set(`${s.provider}:${s.providerSubscriptionId}`, s);
      },
      async finish(provider, id, error) {
        events.set(`${provider}:${id}`, { processed: true, error });
      },
    };
    return { store, subs, events, failOnce: () => (failNext = true) };
  }

  const event: WebhookEvent = {
    id: "evt_9",
    type: "customer.subscription.updated",
    subscription: {
      provider: "stripe",
      providerSubscriptionId: "sub_9",
      providerCustomerId: "cus_9",
      ownerId: OWNER,
      plan: "pro",
      status: "active",
      currency: "USD",
      amountMinor: 3900,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    },
  };

  it("applies an event once and skips redeliveries", async () => {
    const m = memoryStore();
    expect(await applyWebhook("stripe", event, m.store)).toBe("applied");
    expect(await applyWebhook("stripe", event, m.store)).toBe("duplicate");
    expect(m.subs.size).toBe(1);
  });

  it("retries an event whose first attempt failed", async () => {
    const m = memoryStore();
    m.failOnce();
    await expect(applyWebhook("stripe", event, m.store)).rejects.toThrow("db down");
    expect(m.events.get("stripe:evt_9")?.error).toBe("db down");
    expect(await applyWebhook("stripe", event, m.store)).toBe("applied");
  });

  it("acknowledges events that don't touch a subscription", async () => {
    const m = memoryStore();
    expect(await applyWebhook("razorpay", { id: "e", type: "payment.captured", subscription: null }, m.store)).toBe("ignored");
  });
});
