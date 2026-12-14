import "server-only";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

export const hasAnthropic = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Shared SDK client. The SDK retries 429/5xx twice on its own. */
export function anthropic(): Anthropic {
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 120_000 });
  return client;
}

/** Server-side refusal fallback; "default" routes by refusal category. */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";
