import { describe, expect, it } from "vitest";
import { can, ENGINES_FOR } from "@/lib/billing/entitlements";

describe("entitlements", () => {
  it("gives the free plan one scan and two engines", () => {
    expect(ENGINES_FOR.free).toEqual(["openai", "gemini"]);
    expect(can("free", { type: "manual_scan", scansUsed: 0, manualThisWeek: 0 }).ok).toBe(true);
    expect(can("free", { type: "manual_scan", scansUsed: 1, manualThisWeek: 0 }).ok).toBe(false);
  });

  it("enforces the weekly manual-scan quota on paid plans", () => {
    expect(can("pro", { type: "manual_scan", scansUsed: 9, manualThisWeek: 1 }).ok).toBe(true);
    expect(can("pro", { type: "manual_scan", scansUsed: 9, manualThisWeek: 2 }).ok).toBe(false);
    expect(can("agency", { type: "manual_scan", scansUsed: 9, manualThisWeek: 9 }).ok).toBe(true);
  });

  it("checks brand, prompt and competitor limits", () => {
    expect(can("pro", { type: "add_brand", brands: 1 }).ok).toBe(false);
    expect(can("agency", { type: "add_brand", brands: 4 }).ok).toBe(true);
    expect(can("free", { type: "add_prompts", prompts: 0, adding: 3 }).ok).toBe(true);
    expect(can("free", { type: "add_prompts", prompts: 2, adding: 2 }).ok).toBe(false);
    expect(can("pro", { type: "add_competitors", competitors: 3, adding: 3 }).ok).toBe(false);
  });

  it("gates full fixes, weekly scans and white-label", () => {
    expect(can("free", { type: "full_fixes" }).ok).toBe(false);
    expect(can("pro", { type: "weekly_scans" }).ok).toBe(true);
    expect(can("pro", { type: "white_label" }).ok).toBe(false);
    expect(can("agency", { type: "white_label" }).ok).toBe(true);
  });
});
