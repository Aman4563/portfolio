import { describe, expect, it } from "vitest";
import { TRACE_BOX, tracePath } from "../../src/lib/trace.ts";

const points = (d: string) =>
  [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).reduce<number[][]>((acc, v, i) => {
    if (i % 2 === 0) acc.push([v]);
    else acc[acc.length - 1].push(v);
    return acc;
  }, []);

describe("tracePath", () => {
  it("is deterministic per seed and differs between seeds", () => {
    expect(tracePath(1)).toBe(tracePath(1));
    expect(tracePath(1)).not.toBe(tracePath(2));
  });

  it("starts at the left edge, ends at the right edge and stays inside the box", () => {
    for (const seed of [0, 1, 2, 3, 4, 5]) {
      const d = tracePath(seed);
      expect(d.startsWith("M0 ")).toBe(true);
      const pts = points(d);
      expect(pts.at(-1)![0]).toBe(TRACE_BOX.w);
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(TRACE_BOX.w);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(TRACE_BOX.h);
      }
    }
  });

  it("only moves forward in x, so a left-to-right wipe draws it like a pen", () => {
    const d = tracePath(3);
    // Each cubic segment's end points (every third pair after the move) advance in x.
    const ends = points(d).filter((_, i) => i === 0 || i % 3 === 0).map(([x]) => x);
    for (let i = 1; i < ends.length; i++) expect(ends[i]).toBeGreaterThan(ends[i - 1]);
  });
});
