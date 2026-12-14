import type { SubscriptionUpdate, WebhookEvent, ProviderName } from "./provider";

/**
 * Webhook application, independent of storage so it can be tested. Providers
 * retry deliveries and may send them out of order, so:
 * - an event id seen before and processed is acknowledged and skipped;
 * - the subscription row is upserted by (provider, subscription id), and the
 *   profile plan follows from a DB trigger.
 */

export interface WebhookStore {
  /** Returns "new" for a first delivery (or a retry of one that failed), "done" if already processed. */
  begin(provider: ProviderName, event: Pick<WebhookEvent, "id" | "type">, summary: Record<string, unknown>): Promise<"new" | "done">;
  upsertSubscription(sub: SubscriptionUpdate): Promise<void>;
  finish(provider: ProviderName, eventId: string, error: string | null): Promise<void>;
}

export type WebhookResult = "applied" | "ignored" | "duplicate";

/** A small, non-sensitive record of the event; full payloads are never stored or logged. */
export function summarize(event: WebhookEvent): Record<string, unknown> {
  const s = event.subscription;
  return s ? { subscription: s.providerSubscriptionId, plan: s.plan, status: s.status, owner: s.ownerId } : {};
}

export async function applyWebhook(provider: ProviderName, event: WebhookEvent, store: WebhookStore): Promise<WebhookResult> {
  if ((await store.begin(provider, event, summarize(event))) === "done") return "duplicate";
  try {
    if (event.subscription) await store.upsertSubscription(event.subscription);
    await store.finish(provider, event.id, null);
    return event.subscription ? "applied" : "ignored";
  } catch (err) {
    await store.finish(provider, event.id, err instanceof Error ? err.message.slice(0, 300) : "unknown error");
    throw err;
  }
}
