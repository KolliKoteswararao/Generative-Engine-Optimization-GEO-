import { describe, expect, it } from "vitest";
import { aggregateScore, positionScore, resultScore, scoreBand } from "@/lib/geo/score";

describe("score", () => {
  it("ranks earlier positions higher and gives 0 when absent", () => {
    expect(positionScore(1)).toBe(1);
    expect(positionScore(3)).toBe(0.6);
    expect(positionScore(5)).toBe(0.4);
    expect(positionScore(9)).toBe(0.2);
    expect(positionScore(null)).toBe(0);
  });

  it("gives a perfect answer a score of 1 and an absent brand 0", () => {
    expect(resultScore({ mentioned: true, position: 1, cited: true, sentiment: 1 })).toBeCloseTo(1);
    expect(resultScore({ mentioned: false, position: null, cited: false, sentiment: 0 })).toBe(0);
  });

  it("ignores sentiment when the brand isn't mentioned", () => {
    expect(resultScore({ mentioned: false, position: null, cited: false, sentiment: 1 })).toBe(0);
  });

  it("averages results into a 0-100 score with a breakdown", () => {
    const { score, breakdown } = aggregateScore([
      { mentioned: true, position: 1, cited: true, sentiment: 1 },
      { mentioned: false, position: null, cited: false, sentiment: 0 },
    ]);
    expect(score).toBe(50);
    expect(breakdown.mention).toBe(0.5);
    expect(breakdown.citation).toBe(0.5);
  });

  it("returns 0 for an empty run", () => {
    expect(aggregateScore([]).score).toBe(0);
  });

  it("bands scores", () => {
    expect(scoreBand(10)).toBe("Invisible");
    expect(scoreBand(30)).toBe("Emerging");
    expect(scoreBand(60)).toBe("Competitive");
    expect(scoreBand(80)).toBe("Dominant");
  });
});
