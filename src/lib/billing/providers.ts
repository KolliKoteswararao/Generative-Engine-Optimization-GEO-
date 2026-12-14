import "server-only";
import type { Currency } from "./plans";
import { createRazorpay } from "./razorpay";
import { createStripe } from "./stripe";

export const razorpay = createRazorpay();
export const stripe = createStripe();

export const providerFor = (currency: Currency) => (currency === "INR" ? razorpay : stripe);

/** India pays in INR through Razorpay; everyone else in USD through Stripe. */
export function currencyFromHeaders(headers: Headers): Currency {
  return headers.get("x-vercel-ip-country") === "IN" ? "INR" : "USD";
}
