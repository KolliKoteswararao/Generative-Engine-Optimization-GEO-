import { handleWebhook } from "@/lib/billing/handle-webhook";
import { razorpay } from "@/lib/billing/providers";

export const runtime = "nodejs";

export function POST(request: Request) {
  return handleWebhook(request, razorpay);
}
