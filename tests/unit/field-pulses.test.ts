import { describe, expect, it } from "vitest";
import { adjacency, edgesOf, knn, type Graph } from "../../src/visual/graph";
import { createPulses, prng, progress, stepPulses, type PulseOptions } from "../../src/visual/pulses";
import { readFileSync } from "node:fs";

const items = JSON.parse(readFileSync("public/galaxy.json", "utf8")).items as { p: number[] }[];

function graphOf(points: number[][], k = 3): Graph {
  const edges = edgesOf(knn(points, k));
  const len = edges.map(([a, b]) => Math.hypot(...[0, 1, 2].map((d) => points[a][d] - points[b][d])));
  return { n: points.length, edges, adj: adjacency(points.length, edges), len };
}

const real = graphOf(items.map((i) => i.p));
const OPTS: PulseOptions = { count: 12, speed: 0.4, minDur: 900, maxDur: 2600, maxHops: 4, rest: 250 };

describe("prng", () => {
  it("is seeded and stays in [0, 1)", () => {
    const a = prng(7);
    const b = prng(7);
    const xs = Array.from({ length: 200 }, () => a());
    expect(xs).toEqual(Array.from({ length: 200 }, () => b()));
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(prng(8)()).not.toBe(prng(7)());
  });
});

describe("pulses", () => {
  it("creates `count` pulses, each on a real edge, travelling from one end to the other", () => {
    const ps = createPulses(real, 0, prng(1), OPTS);
    expect(ps).toHaveLength(OPTS.count);
    for (const p of ps) {
      const [a, b] = real.edges[p.edge];
      expect([a, b]).toContain(p.from);
      expect([a, b]).toContain(p.to);
      expect(p.from).not.toBe(p.to);
      expect(p.dur).toBeGreaterThanOrEqual(OPTS.minDur);
      expect(p.dur).toBeLessThanOrEqual(OPTS.maxDur);
    }
  });

  it("starts staggered, so the field does not light up all at once", () => {
    const ps = createPulses(real, 1000, prng(1), OPTS);
    expect(new Set(ps.map((p) => p.t0)).size).toBeGreaterThan(OPTS.count / 2);
    for (const p of ps) expect(p.t0).toBeGreaterThanOrEqual(1000);
  });

  it("is deterministic for a seed", () => {
    const run = () => {
      const rng = prng(42);
      const ps = createPulses(real, 0, rng, OPTS);
      const log: number[] = [];
      for (let t = 0; t < 20_000; t += 16) log.push(...stepPulses(ps, real, t, rng, OPTS));
      return { log, last: ps.map((p) => [p.edge, p.from, p.to, p.t0]) };
    };
    expect(run()).toEqual(run());
  });

  it("hops on from the node it reached, never straight back while there is another way", () => {
    const rng = prng(3);
    const ps = createPulses(real, 0, rng, { ...OPTS, maxHops: 1000 });
    let checked = 0;
    for (let t = 0; t < 30_000; t += 16) {
      const before = ps.map((p) => ({ ...p }));
      stepPulses(ps, real, t, rng, { ...OPTS, maxHops: 1000 });
      ps.forEach((p, i) => {
        const was = before[i];
        if (p.edge === was.edge && p.t0 === was.t0) return;
        checked++;
        expect(p.from).toBe(was.to);
        if (real.adj[was.to].length > 1) expect(p.edge).not.toBe(was.edge);
      });
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("reports the nodes reached in each step", () => {
    const rng = prng(5);
    const ps = createPulses(real, 0, rng, OPTS);
    const ends = ps.map((p) => p.to);
    const first = Math.min(...ps.map((p) => p.t0 + p.dur));
    const arrived = stepPulses(ps, real, first, rng, OPTS);
    expect(arrived.length).toBeGreaterThan(0);
    for (const n of arrived) expect(ends).toContain(n);
    expect(stepPulses(ps, real, first, rng, OPTS)).toEqual([]); // same moment again: nothing new
  });

  it("starts a fresh walk elsewhere after maxHops, after a rest", () => {
    const rng = prng(9);
    const opts = { ...OPTS, count: 1, maxHops: 2 };
    const ps = createPulses(real, 0, rng, opts);
    for (let t = 0; t < 20_000; t += 16) {
      stepPulses(ps, real, t, rng, opts);
      expect(ps[0].hop).toBeLessThan(2);
    }
  });

  it("progress runs 0 to 1 along a hop and is 0 while the pulse rests", () => {
    const p = { edge: 0, from: 0, to: 1, t0: 1000, dur: 1000, hop: 0 };
    expect(progress(p, 500)).toBe(0);
    expect(progress(p, 1000)).toBe(0);
    expect(progress(p, 1500)).toBeCloseTo(0.5);
    expect(progress(p, 2500)).toBe(1);
  });

  it("survives a long gap (a backgrounded tab) without replaying it", () => {
    const rng = prng(11);
    const ps = createPulses(real, 0, rng, OPTS);
    stepPulses(ps, real, 1000, rng, OPTS);
    const arrived = stepPulses(ps, real, 3_600_000, rng, OPTS);
    expect(arrived.length).toBeLessThanOrEqual(OPTS.count);
    for (const p of ps) {
      expect(p.t0).toBeGreaterThanOrEqual(3_600_000 - p.dur);
      expect(p.t0 + p.dur).toBeGreaterThan(3_600_000);
    }
  });
});
