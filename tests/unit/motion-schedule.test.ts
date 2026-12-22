import { describe, expect, it } from "vitest";
import { columnDelays, drawProgress, fillSchedule, litCount, staggerDelays, tiltAngles } from "../../src/scripts/motion/schedule.ts";

describe("staggerDelays", () => {
  const A = {};
  const B = {};

  it("staggers siblings that enter together, in reading order: row by row, left to right", () => {
    // A 2x2 grid handed over out of order, with a little sub-pixel noise in the row tops.
    const items = [
      { group: A, top: 400, left: 600 },
      { group: A, top: 100, left: 600 },
      { group: A, top: 100.4, left: 0 },
      { group: A, top: 399.6, left: 0 },
    ];
    expect(staggerDelays(items, 70, 8)).toEqual([210, 70, 0, 140]);
  });

  it("counts each container from zero", () => {
    const items = [
      { group: A, top: 0, left: 0 },
      { group: B, top: 0, left: 0 },
      { group: A, top: 50, left: 0 },
      { group: B, top: 50, left: 0 },
    ];
    expect(staggerDelays(items, 60, 8)).toEqual([0, 0, 60, 60]);
  });

  it("caps the wait, so a long list never keeps its last items back", () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ group: A, top: i * 40, left: 0 }));
    const delays = staggerDelays(items, 60, 6);
    expect(delays.slice(0, 7)).toEqual([0, 60, 120, 180, 240, 300, 360]);
    expect(Math.max(...delays)).toBe(360);
  });

  it("returns nothing for nothing", () => {
    expect(staggerDelays([], 70, 6)).toEqual([]);
  });
});

describe("columnDelays", () => {
  it("ripples column by column, oldest first, across the whole span", () => {
    // Three week columns at x = 30, 44, 58; several cells share a column.
    const xs = [44, 30, 58, 30, 44, 58, 58];
    expect(columnDelays(xs, 600)).toEqual([300, 0, 600, 0, 300, 600, 600]);
  });

  it("a single column starts at once", () => {
    expect(columnDelays([10, 10], 600)).toEqual([0, 0]);
  });
});

describe("fillSchedule", () => {
  it("fills the bar as one continuous sweep: each segment starts where the previous one ends", () => {
    const s = fillSchedule([0.6, 0.3, 0.1], 1000);
    expect(s[0].delay).toBe(0);
    for (let i = 1; i < s.length; i++) expect(s[i].delay).toBeCloseTo(s[i - 1].delay + s[i - 1].duration, 6);
    expect(s.at(-1)!.delay + s.at(-1)!.duration).toBeCloseTo(1000, 6);
  });

  it("eases out over the whole bar: the first 60% of the width takes far less than 60% of the time", () => {
    const [first] = fillSchedule([0.6, 0.4], 1000);
    // easeOutCubic reaches 0.6 at t = 1 - 0.4^(1/3) ≈ 0.263.
    expect(first.duration).toBeCloseTo(263.2, 0);
  });

  it("normalises shares that do not sum to one", () => {
    const a = fillSchedule([3, 1], 800);
    const b = fillSchedule([0.75, 0.25], 800);
    expect(a).toEqual(b);
  });
});

describe("drawProgress", () => {
  it("is 0 until the list's top passes the anchor line, then follows it to 1", () => {
    expect(drawProgress(700, 1000, 500)).toBe(0);
    expect(drawProgress(500, 1000, 500)).toBe(0);
    expect(drawProgress(250, 1000, 500)).toBe(0.25);
    expect(drawProgress(-500, 1000, 500)).toBe(1);
    expect(drawProgress(-2000, 1000, 500)).toBe(1);
  });

  it("an empty list counts as drawn", () => {
    expect(drawProgress(100, 0, 500)).toBe(1);
  });
});

describe("litCount", () => {
  it("lights every dot the drawn line has reached", () => {
    const dots = [13, 420, 900];
    expect(litCount(dots, 0)).toBe(0);
    expect(litCount(dots, 13)).toBe(1);
    expect(litCount(dots, 419.9)).toBe(1);
    expect(litCount(dots, 420)).toBe(2);
    expect(litCount(dots, 5000)).toBe(3);
  });
});

describe("tiltAngles", () => {
  const max = 4;
  it("is flat at the centre", () => {
    const [rx, ry] = tiltAngles(150, 100, 300, 200, max);
    expect(Math.abs(rx)).toBe(0);
    expect(Math.abs(ry)).toBe(0);
  });

  it("turns the side under the pointer toward the viewer", () => {
    // Right edge: rotateY negative brings the right side forward. Top edge: rotateX negative brings the top forward.
    const [, ryRight] = tiltAngles(300, 100, 300, 200, max);
    expect(ryRight).toBeCloseTo(-max, 6);
    const [rxTop] = tiltAngles(150, 0, 300, 200, max);
    expect(rxTop).toBeCloseTo(-max, 6);
  });

  it("never tilts past the maximum, even at a corner or outside the tile", () => {
    for (const [x, y] of [
      [0, 0],
      [300, 200],
      [-50, 400],
      [999, -999],
    ]) {
      const [rx, ry] = tiltAngles(x, y, 300, 200, max);
      expect(Math.hypot(rx, ry)).toBeLessThanOrEqual(max + 1e-9);
    }
  });
});
