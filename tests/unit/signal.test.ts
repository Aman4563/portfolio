import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { heatmap } from "../../src/lib/github.ts";
import { GithubSnapshotSchema } from "../../src/lib/schema.ts";
import { buildSignal, envelope, level, readoutAt, SIGMA, valueText, type Signal } from "../../src/visual/signal.ts";

const commit = (repo: string, date: string) => ({
  repo,
  sha: "a".repeat(40),
  message: "x",
  date,
  url: `https://github.com/Aman4563/${repo}/commit/${"a".repeat(40)}`,
});
const UNTIL = new Date("2026-12-22T01:00:00Z");

describe("buildSignal", () => {
  it("gives one channel per repo, in the given order, over the heatmap's 365 days", () => {
    const s = buildSignal([commit("b", "2026-12-20T10:00:00Z"), commit("a", "2026-12-21T10:00:00Z")], ["a", "b", "c"], UNTIL);
    expect(s.channels.map((c) => c.repo)).toEqual(["a", "b", "c"]);
    expect(s.days).toHaveLength(365);
    expect(s.days.at(-1)).toBe("2026-12-22");
    for (const c of s.channels) expect(c.counts).toHaveLength(365);
    expect(s.channels[2].counts.every((n) => n === 0)).toBe(true);
    expect(s.channels[2].total).toBe(0);
  });

  it("counts a commit on its Asia/Kolkata calendar day, like the heatmap", () => {
    // 20:00 UTC on the 20th is 01:30 on the 21st in Gurugram.
    const s = buildSignal([commit("a", "2026-12-20T20:00:00Z")], ["a"], UNTIL);
    expect(s.channels[0].counts[s.days.indexOf("2026-12-21")]).toBe(1);
  });

  it("ignores repos outside the list and commits outside the window", () => {
    const s = buildSignal([commit("x", "2026-12-20T10:00:00Z"), commit("a", "2025-01-01T10:00:00Z")], ["a"], UNTIL);
    expect(s.channels[0].total).toBe(0);
    expect(s.max).toBe(0);
  });

  it("on the real snapshot, the channels add up to the heatmap, day by day and in total", () => {
    const gh = GithubSnapshotSchema.parse(JSON.parse(readFileSync("data/github.json", "utf8")));
    const repos = (JSON.parse(readFileSync("content/repos.json", "utf8")).repos as { name: string }[]).map((r) => r.name);
    const s = buildSignal(gh.commits, repos, new Date(gh.fetchedAt));
    const all = heatmap(gh.commits.filter((c) => repos.includes(c.repo)), new Date(gh.fetchedAt), "Asia/Kolkata");
    expect(s.days).toEqual(all.map((d) => d.date));
    s.days.forEach((_, i) => expect(s.channels.reduce((a, c) => a + c.counts[i], 0)).toBe(all[i].count));
    expect(s.channels.reduce((a, c) => a + c.total, 0)).toBe(all.reduce((a, d) => a + d.count, 0));
    expect(s.max).toBe(Math.max(...s.channels.flatMap((c) => c.counts)));
    for (const c of s.channels) expect(c.peak).toBe(Math.max(...c.counts));
  });
});

describe("level (shared log scale)", () => {
  it("maps 0 to 0 and the busiest day to 1, monotonically", () => {
    expect(level(0, 500)).toBe(0);
    expect(level(500, 500)).toBe(1);
    let prev = 0;
    for (let n = 1; n <= 500; n++) {
      const v = level(n, 500);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });

  it("keeps a single commit visible next to a 532-commit day (at least a tenth of the height)", () => {
    expect(level(1, 532)).toBeGreaterThanOrEqual(0.1);
  });

  it("is 0 everywhere when nothing was committed", () => {
    expect(level(0, 0)).toBe(0);
  });
});

describe("envelope (smoothing)", () => {
  const lv = (n: number, at: Record<number, number>) => Array.from({ length: n }, (_, i) => at[i] ?? 0);

  it("samples perDay times per day, ending on the last day", () => {
    expect(envelope(lv(10, {}), 4)).toHaveLength(9 * 4 + 1);
  });

  it("keeps an all-zero series exactly zero", () => {
    expect([...envelope(lv(365, {}), 3)].every((v) => v === 0)).toBe(true);
  });

  it("puts an isolated day's peak exactly on that day, at its exact height", () => {
    const e = envelope(lv(40, { 20: 0.6 }), 4);
    expect(e[20 * 4]).toBeCloseTo(0.6, 6); // stored as Float32
    expect(Math.max(...e)).toBeCloseTo(0.6, 6);
    // Falls away on both sides.
    expect(e[20 * 4 - 2]).toBeLessThan(e[20 * 4]);
    expect(e[20 * 4 + 2]).toBeLessThan(e[20 * 4]);
  });

  it("invents nothing far from real activity: exactly zero beyond the kernel (3 sigma)", () => {
    const e = envelope(lv(60, { 30: 1 }), 2);
    let outside = 0;
    for (let i = 0; i < e.length; i++)
      if (Math.abs(i / 2 - 30) > 3 * SIGMA) {
        expect(e[i]).toBe(0);
        outside++;
      }
    expect(outside).toBeGreaterThan(60);
  });

  it("keeps a single commit next to the busiest day: no underflow at the smallest level", () => {
    const small = level(1, 532);
    const e = envelope(lv(40, { 10: small, 30: 1 }), 3);
    expect(e[10 * 3]).toBeCloseTo(small, 6);
    expect(e[10 * 3 + 3]).toBeGreaterThan(0);
  });

  it("is wide enough to read as a ribbon: an isolated day stays above half height for at least 3 days", () => {
    const e = envelope(lv(40, { 20: 1 }), 4);
    expect([...e].filter((v) => v >= 0.5).length).toBeGreaterThanOrEqual(3 * 4);
  });

  it("overshoots a run of equal days by at most 5%", () => {
    const at: Record<number, number> = {};
    for (let d = 10; d < 20; d++) at[d] = 0.5;
    const e = envelope(lv(30, at), 4);
    expect(Math.max(...e)).toBeLessThanOrEqual(0.5 * 1.05);
    expect(e[15 * 4]).toBeGreaterThanOrEqual(0.5);
  });

  it("on the real snapshot, each channel's highest point is on its busiest day", () => {
    const gh = GithubSnapshotSchema.parse(JSON.parse(readFileSync("data/github.json", "utf8")));
    const s = buildSignal(gh.commits, ["finresearch", "lumen-ai-notes"], new Date(gh.fetchedAt));
    for (const c of s.channels) {
      const e = envelope(c.counts.map((n) => level(n, s.max)), 3);
      const top = e.indexOf(Math.max(...e));
      expect(Math.round(top / 3)).toBe(c.counts.indexOf(c.peak));
    }
  });
});

describe("readout", () => {
  const sig: Signal = {
    days: ["2026-10-23", "2026-10-24", "2026-10-25"],
    channels: [
      { repo: "finresearch", counts: [0, 532, 1], total: 533, peak: 532 },
      { repo: "lumen-ai-notes", counts: [0, 171, 1], total: 172, peak: 171 },
    ],
    max: 532,
  };

  it("reads the raw count of a real day for a channel", () => {
    expect(readoutAt(sig, 1, 1)).toEqual({ date: "24 Oct 2026", repo: "lumen-ai-notes", count: 171, text: "24 Oct 2026 · lumen-ai-notes · 171 commits" });
  });

  it("defaults to the busiest channel that day, the first one on a tie", () => {
    expect(readoutAt(sig, 1).repo).toBe("finresearch");
    expect(readoutAt(sig, 2).repo).toBe("finresearch");
    expect(readoutAt(sig, 0).count).toBe(0);
  });

  it("snaps fractional days and clamps to the window", () => {
    expect(readoutAt(sig, 0.6, 0).count).toBe(532);
    expect(readoutAt(sig, -4, 0).date).toBe("23 Oct 2026");
    expect(readoutAt(sig, 99, 0).date).toBe("25 Oct 2026");
  });

  it("says commit for one", () => {
    expect(readoutAt(sig, 2, 0).text).toBe("25 Oct 2026 · finresearch · 1 commit");
  });

  it("gives screen readers every channel for the day", () => {
    expect(valueText(sig, 1)).toBe("24 Oct 2026: finresearch 532 commits, lumen-ai-notes 171 commits");
    expect(valueText(sig, 2)).toBe("25 Oct 2026: finresearch 1 commit, lumen-ai-notes 1 commit");
  });
});
