import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/marketing/logo";
import { safeNextPath } from "@/lib/supabase/env";
import { getUser } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in — GEO Radar" };

const ERRORS: Record<string, string> = {
  not_configured: "Sign-in isn’t set up on this server yet. Add the Supabase keys to .env.local, or open the demo workspace below.",
  oauth: "Google sign-in didn’t start. Try again, or use the email link.",
  link: "That sign-in link has expired or was already used. Send yourself a new one.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  // Arriving from a free scan ("Unlock the full report"): continue to onboarding, which claims it.
  // Arriving from pricing: continue to billing with the chosen currency.
  const fromPricing = typeof params.plan === "string" ? `/settings/billing${params.currency === "INR" || params.currency === "USD" ? `?currency=${params.currency}` : ""}` : null;
  const next = typeof params.scan === "string" ? "/onboarding" : (fromPricing ?? safeNextPath(typeof params.next === "string" ? params.next : null));
  if (await getUser()) redirect(next);
  const errorKey = typeof params.error === "string" ? params.error : undefined;

  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-[380px]">
        <Link href="/" aria-label="GEO Radar home" className="inline-block rounded-control">
          <Logo />
        </Link>
        <h1 className="mt-10 text-2xl font-medium tracking-[-0.03em]">Sign in to GEO Radar</h1>
        <p className="mt-2 text-sm text-muted">We’ll email you a link. New here? The same link creates your account.</p>
        <LoginForm next={next} initialError={errorKey ? ERRORS[errorKey] : undefined} />
        <p className="mt-8 border-t border-line pt-5 text-sm text-muted">
          Want to look around first?{" "}
          <Link href="/brands/lumora" className="text-fg underline decoration-line-strong underline-offset-4 hover:decoration-accent">
            Open the demo workspace
          </Link>
        </p>
      </div>
    </main>
  );
}
