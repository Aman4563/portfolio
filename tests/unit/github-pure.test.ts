import { describe, expect, it } from "vitest";
import { heatmap, isShownRepo, languageMix, latestCommits, windowDays } from "../../src/lib/github";
import type { Commit, Policy } from "../../src/lib/schema";

const policy: Policy = {
  source: "test",
  login: "Aman4563",
  neverShow: ["Aman4563.github.io"],
  excludeOwners: [],
  bannedWords: [],
};
const c = (date: string, message: string | null = "m", sha = date): Commit => ({
  repo: "r",
  sha,
  message,
  date,
  url: "https://github.com/Aman4563/r/commit/" + sha,
});

describe("isShownRepo", () => {
  it("rejects Aman4563.github.io and forks", () => {
    expect(isShownRepo("Aman4563/Aman4563.github.io", policy)).toBe(false);
    expect(isShownRepo("Aman4563.github.io", policy)).toBe(false);
    expect(isShownRepo("Aman4563/finresearch", policy)).toBe(true);
  });
});

describe("heatmap", () => {
  const until = new Date("2026-12-21T05:00:00Z");
  it("has 365 days", () => {
    const h = heatmap([], until, "Asia/Kolkata");
    expect(h).toHaveLength(365);
    expect(h[364].date).toBe("2026-12-21");
    expect(h[0].date).toBe("2025-12-22");
    expect(windowDays(until, "Asia/Kolkata")).toHaveLength(365);
  });
  it("buckets in Asia/Kolkata", () => {
    const h = heatmap([c("2026-12-20T19:00:00Z")], until, "Asia/Kolkata");
    expect(h.find((d) => d.date === "2026-12-21")!.count).toBe(1);
    expect(h.find((d) => d.date === "2026-12-20")!.count).toBe(0);
  });
  it("ignores commits outside the window", () => {
    const h = heatmap([c("2025-12-21T10:00:00Z"), c("2025-12-22T10:00:00Z")], until, "Asia/Kolkata");
    expect(h.reduce((a, d) => a + d.count, 0)).toBe(1);
  });
});

describe("latestCommits", () => {
  it("returns newest first and skips null messages", () => {
    const out = latestCommits([c("2026-01-01T00:00:00Z"), c("2026-03-01T00:00:00Z", null), c("2026-02-01T00:00:00Z")], 5);
    expect(out.map((x) => x.date)).toEqual(["2026-02-01T00:00:00Z", "2026-01-01T00:00:00Z"]);
    expect(latestCommits([c("2026-01-01T00:00:00Z"), c("2026-02-01T00:00:00Z")], 1)).toHaveLength(1);
  });
});

describe("languageMix", () => {
  const repo = (languages: Record<string, number>) => ({
    commitsTotal: 1, commitsLastYear: 1, mergedPrs: 0, stars: 0, pushedAt: "x", releases: { count: 0 }, languages,
  });
  it("shares sum to 1 and keeps top 6 plus Other", () => {
    const mix = languageMix({
      a: repo({ A: 100, B: 90, C: 80, D: 70, E: 60 }),
      b: repo({ F: 50, G: 40, H: 30, A: 10 }),
    });
    expect(mix).toHaveLength(7);
    expect(mix[0].language).toBe("A");
    expect(mix[6].language).toBe("Other");
    expect(mix.reduce((a, m) => a + m.share, 0)).toBeCloseTo(1, 10);
  });
  it("has no Other when 6 or fewer languages", () => {
    const mix = languageMix({ a: repo({ A: 3, B: 1 }) });
    expect(mix.map((m) => m.language)).toEqual(["A", "B"]);
  });
});

describe("feedCommits", () => {
  it("drops merge noise, null and banned messages, newest first, at most n", async () => {
    const { feedCommits, isMergeNoise } = await import("../../src/lib/github");
    expect(isMergeNoise("Merge pull request #215 from a/b")).toBe(true);
    expect(isMergeNoise("Merge main into feat/x")).toBe(true);
    expect(isMergeNoise("Merge branch 'x' into y")).toBe(true);
    expect(isMergeNoise("Merge the two parsers")).toBe(false);
    const out = feedCommits(
      [
        c("2026-01-01T00:00:00Z", "Real work"),
        c("2026-01-05T00:00:00Z", "Merge pull request #1 from a/b"),
        c("2026-01-04T00:00:00Z", "Add Claude agent"),
        c("2026-01-03T00:00:00Z", null),
        c("2026-01-02T00:00:00Z", "Merge main into feat/y"),
        c("2026-01-06T00:00:00Z", "Newest real"),
      ],
      ["Claude"],
      5,
    );
    expect(out.map((x) => x.message)).toEqual(["Newest real", "Real work"]);
    expect(feedCommits([c("2026-01-01T00:00:00Z"), c("2026-01-02T00:00:00Z", "n", "b")], [], 1)).toHaveLength(1);
  });
});
