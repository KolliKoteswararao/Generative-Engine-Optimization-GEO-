import { Sidebar } from "@/components/dashboard/sidebar";
import { PLANS } from "@/lib/billing/plans";
import { demoWorlds } from "@/lib/data/demo";
import { getWorkspace } from "@/lib/data/repo";

export const metadata = { title: "Workspace — GEO Radar" };

/** Workspace shell. The proxy guards these routes; demo brands stay public. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ws = await getWorkspace();
  const plan = PLANS.find((p) => p.tier === ws.plan) ?? PLANS[0]!;
  const demoBrands = (await demoWorlds()).map((w) => w.brand);

  return (
    <div className="md:flex">
      <Sidebar
        brands={ws.brands}
        demoBrands={demoBrands}
        plan={{ name: plan.name, promptsUsed: ws.promptsUsed, promptsLimit: plan.limits.prompts, canUpgrade: plan.tier !== "agency" }}
        account={ws.user ? { email: ws.user.email } : null}
      />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
