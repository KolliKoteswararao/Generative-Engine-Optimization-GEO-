import Link from "next/link";
import { redirect } from "next/navigation";
import { Panel } from "@/components/dashboard/primitives";
import { buttonVariants } from "@/components/ui/button";
import { PLANS } from "@/lib/billing/plans";
import { getWorkspace } from "@/lib/data/repo";

export const metadata = { title: "Settings — GEO Radar" };

export default async function SettingsPage() {
  const ws = await getWorkspace();
  if (!ws.user) redirect("/login?next=/settings");
  const plan = PLANS.find((p) => p.tier === ws.plan) ?? PLANS[0]!;

  return (
    <div className="mx-auto max-w-[720px] px-4 pt-8 pb-16 sm:px-8">
      <h1 className="text-2xl font-medium tracking-[-0.03em]">Settings</h1>
      <div className="mt-6 grid gap-3">
        <Panel className="p-5">
          <h2 className="text-sm font-medium">Account</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-[140px_1fr]">
            <dt className="text-subtle">Email</dt>
            <dd className="truncate">{ws.user.email}</dd>
            <dt className="text-subtle">Brands</dt>
            <dd>
              <span className="font-mono tabular">{ws.brands.length}</span> of <span className="font-mono tabular">{plan.limits.brands}</span>
            </dd>
          </dl>
          <form action="/auth/signout" method="post" className="mt-4">
            <button type="submit" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Sign out
            </button>
          </form>
        </Panel>
        <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm font-medium">{plan.name} plan</h2>
            <p className="mt-1 text-sm text-muted">{plan.summary}</p>
          </div>
          <Link href="/settings/billing" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Manage billing
          </Link>
        </Panel>
      </div>
    </div>
  );
}
