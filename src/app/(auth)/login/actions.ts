"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp, hashKey, rateLimit } from "@/lib/rate-limit";
import { appUrl, isSupabaseConfigured, safeNextPath } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string; field?: "email" };

const NOT_CONFIGURED = "Sign-in isn’t set up on this server yet. Add the Supabase keys to .env.local, or open the demo workspace below.";

function callbackUrl(next: string): string {
  return `${appUrl()}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
}

const EmailForm = z.object({
  email: z.email("Enter an email address like you@company.com").max(254),
  next: z.string().max(500).optional(),
});

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = EmailForm.safeParse({ email: String(formData.get("email") ?? "").trim(), next: formData.get("next") ?? undefined });
  if (!parsed.success) return { status: "error", field: "email", message: parsed.error.issues[0]?.message ?? "Check your email address." };

  const supabase = await createClient();
  if (!supabase) return { status: "error", message: NOT_CONFIGURED };

  // Per visitor, and per address so nobody can flood someone else's inbox.
  const QUARTER_HOUR = 15 * 60 * 1000;
  const byIp = await rateLimit(`login-ip:${hashKey(clientIp(await headers()))}`, 20, QUARTER_HOUR);
  const allowed = byIp.ok && (await rateLimit(`login-email:${hashKey(parsed.data.email.toLowerCase())}`, 5, QUARTER_HOUR)).ok;
  if (!allowed) return { status: "error", message: "Too many sign-in emails. Wait 15 minutes, then try again." };

  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { emailRedirectTo: callbackUrl(parsed.data.next ?? "/dashboard"), shouldCreateUser: true },
  });
  if (error) {
    // Rate limits are the common case; the message from Supabase is user-safe.
    return { status: "error", message: error.status === 429 ? "Too many sign-in emails. Wait a minute, then try again." : "We couldn’t send the link. Try again in a moment." };
  }
  return { status: "sent", email: parsed.data.email };
}

export async function signInWithGoogle(formData: FormData): Promise<void> {
  const next = String(formData.get("next") ?? "/dashboard");
  const supabase = await createClient();
  if (!supabase || !isSupabaseConfigured()) redirect(`/login?error=not_configured`);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(next) },
  });
  if (error || !data.url) redirect(`/login?error=oauth`);
  redirect(data.url);
}
