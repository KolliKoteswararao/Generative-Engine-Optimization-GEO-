import { describe, expect, it } from "vitest";
import { latestPerWeek, weekKey } from "@/lib/geo/analysis";

describe("weekly history", () => {
  it("keys weeks by their Monday (UTC)", () => {
    expect(weekKey("2026-12-11T17:00:00Z")).toBe("2026-12-07"); // Friday
    expect(weekKey("2026-12-07T00:00:00Z")).toBe("2026-12-07"); // Monday
    expect(weekKey("2026-12-06T23:59:59Z")).toBe("2026-11-30"); // Sunday
  });

  it("keeps the latest run of each week, newest first, up to the limit", () => {
    const runs = [
      { id: "fri-late", at: "2026-12-11T18:00:00Z" },
      { id: "fri-early", at: "2026-12-11T09:00:00Z" },
      { id: "mon", at: "2026-12-07T03:00:00Z" },
      { id: "prev-week", at: "2026-12-01T03:00:00Z" },
      { id: "unfinished", at: null },
      { id: "older", at: "2026-11-20T03:00:00Z" },
    ];
    expect(latestPerWeek(runs, (r) => r.at, 8).map((r) => r.id)).toEqual(["fri-late", "prev-week", "older"]);
    expect(latestPerWeek(runs, (r) => r.at, 2).map((r) => r.id)).toEqual(["fri-late", "prev-week"]);
  });
});
