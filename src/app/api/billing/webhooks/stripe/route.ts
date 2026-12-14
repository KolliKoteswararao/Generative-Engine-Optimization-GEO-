import { handleWebhook } from "@/lib/billing/handle-webhook";
import { stripe } from "@/lib/billing/providers";

export const runtime = "nodejs";

export function POST(request: Request) {
  return handleWebhook(request, stripe);
}
