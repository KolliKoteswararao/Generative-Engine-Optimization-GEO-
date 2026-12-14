import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { limitsFor } from "@/lib/billing/entitlements";
import { getWorkspace } from "@/lib/data/repo";
import { buildStarterPrompts } from "@/lib/geo/prompts";
import { findClaimableScan, SCAN_COOKIE } from "@/lib/geo/public-scans";
import { OnboardingForm } from "./onboarding-form";

export const metadata = { title: "Track your brand — GEO Radar" };

export default async function OnboardingPage() {
  const ws = await getWorkspace();
  if (!ws.user) redirect("/login?next=/onboarding");
  const limits = limitsFor(ws.plan);

  if (ws.brands.length >= limits.brands) {
    return (
      <div className="mx-auto max-w-[560px] px-4 pt-16 pb-16 sm:px-8">
        <h1 className="text-2xl font-medium tracking-[-0.03em]">You’re tracking as many brands as your plan allows</h1>
        <p className="mt-2 text-sm text-muted">
          Your plan tracks {limits.brands} brand{limits.brands === 1 ? "" : "s"}. The Agency plan tracks up to 5, each with weekly scans.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/settings/billing" className={buttonVariants()}>
            Compare plans
          </Link>
          <Link href="/dashboard" className={buttonVariants({ variant: "ghost" })}>
            Back to your brands
          </Link>
        </div>
      </div>
    );
  }

  const scan = await findClaimableScan((await cookies()).get(SCAN_COOKIE)?.value, ws.user.id);
  const prompts = (scan?.prompts.length ? scan.prompts : scan ? buildStarterPrompts(scan.keyword) : []).slice(0, limits.prompts);
  const competitors = (scan?.competitors ?? []).slice(0, limits.competitors).map((c) => (c.domain ? `${c.name}, ${c.domain}` : c.name));

  return (
    <div className="mx-auto max-w-[640px] px-4 pt-12 pb-16 sm:px-8">
      <h1 className="text-2xl font-medium tracking-[-0.03em]">{scan ? `Keep tracking ${scan.brand}` : "Add the brand you want to track"}</h1>
      <p className="mt-2 max-w-[56ch] text-sm text-muted">
        {scan
          ? "We filled this in from your free scan, including the competitors the engines named. Check it, then start tracking."
          : "Tell us what you sell and who you compete with. We’ll ask the AI engines the questions your buyers ask."}
      </p>
      <div className="mt-8 rounded-panel border border-line bg-surface-1 p-5 sm:p-6">
        <OnboardingForm
          scanId={scan?.id}
          limits={{ prompts: limits.prompts, competitors: limits.competitors }}
          defaults={{
            name: scan?.brand ?? "",
            website: scan?.website ?? "",
            keyword: scan?.keyword ?? "",
            prompts: prompts.join("\n"),
            competitors: competitors.join("\n"),
          }}
        />
      </div>
    </div>
  );
}
