import "server-only";
import { NextResponse } from "next/server";
import { readText } from "@/lib/security/request";
import { WebhookError, type PaymentProvider } from "./provider";
import { supabaseWebhookStore } from "./store";
import { applyWebhook, type WebhookStore } from "./webhook";

/** Shared webhook route body: verify on the raw text, apply idempotently, answer fast. */
export async function handleWebhook(request: Request, provider: PaymentProvider, store: () => WebhookStore = supabaseWebhookStore) {
  const raw = await readText(request, 1_000_000);
  if (raw === null) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let event;
  try {
    event = provider.parseWebhook(raw, request.headers);
  } catch (err) {
    if (err instanceof WebhookError) {
      console.warn(`[billing] ${provider.name} webhook rejected: ${err.message}`);
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
  try {
    const result = await applyWebhook(provider.name, event, store());
    return NextResponse.json({ received: true, result });
  } catch (err) {
    console.error(`[billing] ${provider.name} event ${event.id} failed:`, err instanceof Error ? err.message : "unknown error");
    // 500 makes the provider retry later.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
