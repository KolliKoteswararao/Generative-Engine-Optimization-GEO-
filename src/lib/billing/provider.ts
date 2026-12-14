import type { Currency, PlanTier } from "./plans";

/**
 * Payment providers behind one interface. Razorpay bills INR, Stripe bills USD.
 * Pure parsing and signature checks live here so they can be unit-tested
 * without network access; HTTP calls take an injectable fetch.
 */

export type ProviderName = "razorpay" | "stripe";
export type PaidPlan = Exclude<PlanTier, "free">;
export type SubStatus = "incomplete" | "trialing" | "active" | "past_due" | "halted" | "canceled";

export interface SubscriptionUpdate {
  provider: ProviderName;
  providerSubscriptionId: string;
  providerCustomerId: string | null;
  ownerId: string;
  plan: PaidPlan;
  status: SubStatus;
  currency: Currency;
  amountMinor: number;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface WebhookEvent {
  id: string;
  type: string;
  /** Null for event types that don't change a subscription (acknowledged, not applied). */
  subscription: SubscriptionUpdate | null;
}

export interface CheckoutInput {
  ownerId: string;
  email: string;
  plan: PaidPlan;
  appUrl: string;
}

export interface PaymentProvider {
  name: ProviderName;
  currency: Currency;
  isConfigured(): boolean;
  createCheckout(input: CheckoutInput): Promise<{ url: string }>;
  /** Verifies the signature over the exact raw body, then parses. Throws WebhookError on a bad signature. */
  parseWebhook(rawBody: string, headers: Headers, now?: number): WebhookEvent;
}

export class WebhookError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 = 400,
  ) {
    super(message);
    this.name = "WebhookError";
  }
}

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

export const toIso = (unixSeconds: number | null | undefined) => (unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null);

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
