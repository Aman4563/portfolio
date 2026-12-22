import { describe, expect, it } from "vitest";
import { createScheduler, mulberry32, type Pulse } from "../../src/visual/graph-pulses";

const run = (weights: number[], seconds: number, opts: Partial<Parameters<typeof createScheduler>[1]> = {}) => {
  const s = createScheduler(weights, { rate: 3, seed: 7, minGap: 0.6, maxActive: 6, duration: () => 1.4, ...opts });
  const out: Pulse[] = [];
  for (let t = 0; t <= seconds; t += 1 / 60) out.push(...s.until(t));
  return out;
};

describe("mulberry32", () => {
  it("is deterministic per seed and stays in [0, 1)", () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(2)()).not.toBe(xs[0]);
  });
});

describe("pulse scheduler", () => {
  it("is deterministic for a seed", () => {
    expect(run([3, 1, 2], 30)).toEqual(run([3, 1, 2], 30));
    expect(run([3, 1, 2], 30, { seed: 8 })).not.toEqual(run([3, 1, 2], 30));
  });

  it("never fires an edge with zero weight", () => {
    const out = run([2, 0, 1, 0], 120);
    expect(out.length).toBeGreaterThan(100);
    expect(out.filter((p) => p.edge === 1 || p.edge === 3)).toEqual([]);
  });

  it("fires edges in proportion to their weights over time", () => {
    const out = run([6, 3, 1], 600, { maxActive: 100, minGap: 0 });
    const share = (e: number) => out.filter((p) => p.edge === e).length / out.length;
    expect(share(0)).toBeCloseTo(0.6, 1);
    expect(share(1)).toBeCloseTo(0.3, 1);
    expect(share(2)).toBeCloseTo(0.1, 1);
  });

  it("averages the requested rate when nothing holds it back", () => {
    const out = run([1, 1], 300, { rate: 2, maxActive: 100, minGap: 0 });
    expect(out.length / 300).toBeGreaterThan(1.8);
    expect(out.length / 300).toBeLessThan(2.2);
  });

  it("starts pulses in time order, each with its edge's duration", () => {
    const out = run([1, 2], 60, { duration: (e) => (e === 0 ? 1 : 2) });
    for (let i = 1; i < out.length; i++) expect(out[i].start).toBeGreaterThanOrEqual(out[i - 1].start);
    for (const p of out) expect(p.duration).toBe(p.edge === 0 ? 1 : 2);
  });

  it("keeps pulses on one edge at least minGap apart and never more than maxActive in flight", () => {
    const out = run([5, 1], 120, { rate: 8, maxActive: 4, minGap: 0.5 });
    for (const e of [0, 1]) {
      const starts = out.filter((p) => p.edge === e).map((p) => p.start);
      for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(0.5 - 1e-9);
    }
    for (const p of out) {
      const flying = out.filter((q) => q.start <= p.start && q.start + q.duration > p.start).length;
      expect(flying).toBeLessThanOrEqual(4);
    }
  });

  it("with no weight at all schedules nothing", () => {
    expect(run([0, 0], 60)).toEqual([]);
    expect(run([], 60)).toEqual([]);
  });

  it("after a long pause (hidden tab) does not burst to catch up", () => {
    const s = createScheduler([1, 1], { rate: 3, seed: 1, minGap: 0.2, maxActive: 6, duration: () => 1 });
    s.until(1);
    expect(s.until(600).length).toBeLessThanOrEqual(6);
  });
});
