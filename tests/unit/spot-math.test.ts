import { describe, expect, it } from "vitest";
import { cellOffset, ease } from "../../src/visual/spot-math.ts";

describe("cellOffset", () => {
  it("moves the disc's dots back by the remainder of a cell, so disc + dots land on the page grid", () => {
    for (const x of [0, 5, 21.5, 22, 260, -37, 1234.6]) {
      const o = cellOffset(x, 22);
      expect(o).toBeLessThanOrEqual(0);
      expect(o).toBeGreaterThan(-22);
      // Where the disc's first dot lands: a whole number of cells from the page origin.
      const landed = (x + o) / 22;
      expect(Math.abs(landed - Math.round(landed))).toBeLessThan(1e-9);
    }
  });
});

describe("ease", () => {
  it("closes more of the gap on a slow frame, none for no time, all of it in the limit", () => {
    expect(ease(0, 90)).toBe(0);
    expect(ease(16, 90)).toBeGreaterThan(0);
    expect(ease(64, 90)).toBeGreaterThan(ease(16, 90));
    expect(ease(1e6, 90)).toBeCloseTo(1, 9);
    expect(ease(-5, 90)).toBe(0);
  });
});
