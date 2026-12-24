import { describe, expect, it } from "vitest";
import { experiment } from "../../src/lib/experiment.ts";
import { FIRST_SOLVE, rewardChart, solvedWithin } from "../../src/lib/figures.ts";
import { chartNote, longDate, monthYear, numbersFrom, onlyTotal, periodLabel, periodTotals, stars, thousands } from "../../src/lib/format.ts";
import { sample } from "./sample.ts";

describe("the training experiment", () => {
  const { visible, hidden } = experiment();
  const last = (a: number[]) => a.at(-1)!;
  it("ends with a high score and little work when the tests can be cheated", () => {
    expect(last(visible.score)).toBeGreaterThan(90);
    expect(last(visible.work)).toBeLessThan(30);
  });
  it("ends with a score that is the work when tests are hidden", () => {
    expect(hidden.score).toEqual(hidden.work);
    expect(last(hidden.work)).toBeGreaterThan(80);
  });
  it("cheats more late in training only with visible tests", () => {
    const share = (a: typeof visible) => {
      const late = a.attempts.filter((x) => x.step > 800);
      return late.filter((x) => x.cheat).length / late.length;
    };
    expect(share(visible)).toBeGreaterThan(0.8);
    expect(share(hidden)).toBeLessThan(0.05);
    expect(visible.attempts).toHaveLength(6000);
  });
  it("draws without a broken number, at any width and moment", () => {
    for (const width of [252, 390, 1280]) for (const upTo of [0, 0.5, 1]) expect(rewardChart(visible, { width, sealed: false, upTo })).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe("Pass@k", () => {
  it("only grows with more tries", () => {
    const counts = Array.from({ length: 10 }, (_, i) => solvedWithin(i + 1));
    expect(FIRST_SOLVE).toHaveLength(100);
    expect([...counts].sort((a, b) => a - b)).toEqual(counts);
    expect(counts[9]).toBeGreaterThan(counts[0]);
    expect(counts[9]).toBeLessThan(100);
  });
});

describe("format", () => {
  it("writes dates in full, on Gurugram's calendar", () => {
    expect(longDate("2026-12-22")).toBe("22 December 2026");
    expect(longDate("2026-12-22T19:00:00Z")).toBe("23 December 2026");
    expect(monthYear("2025-04")).toBe("April 2025");
    expect(monthYear(null)).toBe("now");
  });
  it("shortens star counts without rounding up a small one", () => {
    expect([0, 949, 950, 1000, 1520, 2997, 9949, 12345].map(stars)).toEqual(["0", "949", "1k", "1k", "1.5k", "3k", "9.9k", "12k"]);
    expect(thousands(3323)).toBe("3,323");
  });
  it("names one thing in the singular", () => {
    expect(periodTotals("recent", sample().act.recent)).toEqual([
      [6, "contributions since September"],
      [4, "commits"],
      [1, "pull request"],
      [1, "issue"],
    ]);
  });
  it("names the recent period by where it starts", () => {
    const p = sample().act.recent;
    const later = { ...p, from: "2026-10-16" };
    expect([periodLabel("recent", p), periodLabel("recent", later), periodLabel("2027", p)]).toEqual(["Since September", "Last 12 months", "2027"]);
    expect(periodTotals("recent", later)[0][1]).toBe("contributions in the last 12 months");
  });
  it("knows a period GitHub gives no details for", () => {
    const p = sample().act.recent;
    expect(onlyTotal(p)).toBe(false);
    expect(onlyTotal({ ...p, commits: 0, prs: 0, issues: 0 })).toBe(true);
    expect(onlyTotal({ ...p, total: 0, commits: 0, prs: 0, issues: 0 })).toBe(false);
  });
  it("mentions orange marks only when there are some", () => {
    expect(chartNote("2026-12-22T06:00:00Z", "week", true)).toContain("Orange");
    // A date is never after today, whatever a clock somewhere says.
    const today = longDate(new Date().toISOString());
    expect(numbersFrom("2099-01-01T00:00:00Z")).toBe(`GitHub numbers from ${today}.`);
    expect(chartNote("2099-01-01T00:00:00Z", "day", false)).toContain(`count on ${today}.`);
    expect(chartNote("2026-12-22T06:00:00Z", "day", false)).not.toContain("Orange");
  });
});
