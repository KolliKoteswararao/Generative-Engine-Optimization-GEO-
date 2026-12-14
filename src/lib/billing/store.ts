import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WebhookStore } from "./webhook";

/** billing_events + subscriptions via the service role. */
export function supabaseWebhookStore(): WebhookStore {
  const db = createAdminClient();
  return {
    async begin(provider, event, summary) {
      const { error } = await db.from("billing_events").insert({ provider, event_id: event.id, event_type: event.type, payload: summary });
      if (!error) return "new";
      if (error.code !== "23505") throw new Error(`billing_events: ${error.message}`);
      // Seen before: skip only if it was processed without error, otherwise retry it.
      const { data } = await db.from("billing_events").select("processed_at, error").eq("provider", provider).eq("event_id", event.id).maybeSingle();
      return data?.processed_at && !data.error ? "done" : "new";
    },
    async upsertSubscription(s) {
      const { error } = await db.from("subscriptions").upsert(
        {
          owner_id: s.ownerId,
          provider: s.provider,
          provider_customer_id: s.providerCustomerId,
          provider_subscription_id: s.providerSubscriptionId,
          plan: s.plan,
          status: s.status,
          currency: s.currency,
          amount_minor: s.amountMinor,
          current_period_start: s.currentPeriodStart,
          current_period_end: s.currentPeriodEnd,
          cancel_at_period_end: s.cancelAtPeriodEnd,
        },
        { onConflict: "provider,provider_subscription_id" },
      );
      if (error) throw new Error(`subscriptions: ${error.message}`);
    },
    async finish(provider, eventId, error) {
      await db.from("billing_events").update({ processed_at: new Date().toISOString(), error }).eq("provider", provider).eq("event_id", eventId);
    },
  };
}
