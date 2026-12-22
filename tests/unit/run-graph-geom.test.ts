import { describe, expect, it } from "vitest";
import { control, pick, qLength, qPoint, toViewBox } from "../../src/visual/graph-geom";

describe("edge curves", () => {
  it("bends to one side of the chord, by a share of its length", () => {
    const c = control({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.2);
    expect(c.x).toBeCloseTo(50, 9);
    expect(Math.abs(c.y)).toBeCloseTo(20, 9);
    // The same bend on the reversed chord bends the other way: a consistent clockwise sweep.
    expect(control({ x: 100, y: 0 }, { x: 0, y: 0 }, 0.2).y).toBeCloseTo(-c.y, 9);
  });

  it("qPoint runs from the start to the end through the curve", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    const c = control(a, b, 0.2);
    expect(qPoint(a, c, b, 0)).toEqual(a);
    expect(qPoint(a, c, b, 1)).toEqual(b);
    const mid = qPoint(a, c, b, 0.5);
    expect(mid.x).toBeCloseTo(50, 9);
    expect(mid.y).toBeCloseTo(c.y / 2, 9);
  });

  it("qLength is the chord for a straight curve and longer for a bent one", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 300, y: 400 };
    expect(qLength(a, control(a, b, 0), b)).toBeCloseTo(500, 3);
    expect(qLength(a, control(a, b, 0.25), b)).toBeGreaterThan(500);
  });
});

describe("pick", () => {
  const nodes = [
    { x: 100, y: 100, r: 14 },
    { x: 140, y: 100, r: 4 },
    { x: 300, y: 300, r: 6 },
  ];

  it("finds the node under the point", () => {
    expect(pick(nodes, 100, 100)).toBe(0);
    expect(pick(nodes, 300, 305)).toBe(2);
  });

  it("gives small nodes a comfortable hit radius, and touch a bigger one", () => {
    expect(pick(nodes, 300, 312)).toBe(2); // 12 px from a 6 px node: inside the minimum radius
    expect(pick(nodes, 300, 324)).toBe(-1);
    expect(pick(nodes, 300, 324, { touch: true })).toBe(2);
  });

  it("picks the nearest edge of two candidates, so a small node beside a big one stays reachable", () => {
    const pair = [
      { x: 100, y: 100, r: 14 },
      { x: 125, y: 100, r: 4 },
    ];
    expect(pick(pair, 118, 100)).toBe(1); // inside the big node's hit area too, but nearer the small node's edge
    expect(pick(pair, 108, 100)).toBe(0);
  });

  it("returns -1 away from every node and for an empty graph", () => {
    expect(pick(nodes, 220, 200)).toBe(-1);
    expect(pick([], 0, 0)).toBe(-1);
  });
});

describe("toViewBox", () => {
  it("maps client coordinates into an SVG viewBox drawn with xMidYMid meet", () => {
    // A 600x500 viewBox in a 300x500 box: scale 0.5, letterboxed vertically by 125 px.
    const p = toViewBox(150, 250, { left: 0, top: 0, width: 300, height: 500 }, { w: 600, h: 500 });
    expect(p.x).toBeCloseTo(300, 9);
    expect(p.y).toBeCloseTo(250, 9);
    const q = toViewBox(0, 125, { left: 0, top: 0, width: 300, height: 500 }, { w: 600, h: 500 });
    expect(q.x).toBeCloseTo(0, 9);
    expect(q.y).toBeCloseTo(0, 9);
    expect(p.scale).toBeCloseTo(2, 9);
  });
});
