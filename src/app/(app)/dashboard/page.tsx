import { redirect } from "next/navigation";
import { getWorkspace } from "@/lib/data/repo";

export default async function DashboardPage() {
  const ws = await getWorkspace();
  const [first] = ws.brands;
  if (first) redirect(`/brands/${first.id}`);
  redirect(ws.user ? "/onboarding" : "/login");
}
