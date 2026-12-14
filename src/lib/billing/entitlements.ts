import { ACTIVE_ENGINES, type Engine } from "@/lib/geo/types";
import { PLANS, type PlanTier } from "./plans";

/**
 * What each plan may do. Limits come from plans.ts (mirrored in SQL by
 * plan_limits() and enforced again by triggers); this file adds the rules
 * that aren't simple counts.
 */

export const ENGINES_FOR: Record<PlanTier, readonly Engine[]> = {
  free: ACTIVE_ENGINES,
  pro: ACTIVE_ENGINES,
  agency: ACTIVE_ENGINES,
};

export const MANUAL_SCANS_PER_WEEK: Record<PlanTier, number> = { free: 0, pro: 2, agency: 10 };

export type Action =
  | { type: "add_brand"; brands: number }
  | { type: "add_prompts"; prompts: number; adding: number }
  | { type: "add_competitors"; competitors: number; adding: number }
  /** `scansUsed`: scans the owner ever ran that didn't fail, including for deleted brands; `manualThisWeek`: last 7 days. */
  | { type: "manual_scan"; scansUsed: number; manualThisWeek: number }
  /** The automatic scan after adding a brand. Capped per week so deleting and re-adding brands isn't free scanning. */
  | { type: "first_scan"; scansUsed: number; firstScansThisWeek: number }
  | { type: "weekly_scans" }
  | { type: "full_fixes" }
  | { type: "white_label" };

export type Verdict = { ok: true } | { ok: false; reason: string; upgrade: boolean };

const no = (reason: string, upgrade = true): Verdict => ({ ok: false, reason, upgrade });
const yes: Verdict = { ok: true };

export function limitsFor(plan: PlanTier) {
  return (PLANS.find((p) => p.tier === plan) ?? PLANS[0]!).limits;
}

export function can(plan: PlanTier, action: Action): Verdict {
  const limits = limitsFor(plan);
  switch (action.type) {
    case "add_brand":
      return action.brands < limits.brands ? yes : no(plan === "agency" ? "Your plan tracks up to 5 brands." : "Tracking more brands needs the Agency plan.", plan !== "agency");
    case "add_prompts":
      return action.prompts + action.adding <= limits.prompts
        ? yes
        : no(`Your plan tracks up to ${limits.prompts} prompts.`, plan !== "agency");
    case "add_competitors":
      return action.competitors + action.adding <= limits.competitors
        ? yes
        : no(`Your plan tracks up to ${limits.competitors} competitors per brand.`, plan !== "agency");
    case "manual_scan":
      if (plan === "free") {
        // The free plan includes one instant scan; a failed first scan can be retried.
        return action.scansUsed === 0 ? yes : no("The free plan includes one scan. Upgrade to Pro for weekly scans and 2 extra scans a week.");
      }
      return action.manualThisWeek < MANUAL_SCANS_PER_WEEK[plan]
        ? yes
        : no(`You’ve used your ${MANUAL_SCANS_PER_WEEK[plan]} extra scans this week. Weekly scans still run automatically.`, plan === "pro");
    case "first_scan":
      if (plan === "free") return can(plan, { type: "manual_scan", scansUsed: action.scansUsed, manualThisWeek: 0 });
      return action.firstScansThisWeek < limits.brands * 2 ? yes : no("You’ve added several brands this week. This one is scanned on its weekly schedule.", false);
    case "weekly_scans":
    case "full_fixes":
      return plan === "free" ? no("Upgrade to Pro to unlock this.") : yes;
    case "white_label":
      return plan === "agency" ? yes : no("White-label reports are part of the Agency plan.");
  }
}
