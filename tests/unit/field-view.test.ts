import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameraDistance, projectPoint, radiusOf } from "../../src/scripts/galaxy-scene";
import {
  PARALLAX,
  POSE,
  SWAY,
  WOBBLE,
  depthCue,
  edgeFade,
  extent,
  fitFrame,
  haloPx,
  project,
  sway,
  wobble,
} from "../../src/visual/view";

const items = JSON.parse(readFileSync("public/galaxy.json", "utf8")).items as { p: number[] }[];
const xyz = Float32Array.from(items.flatMap((i) => i.p));
const radius = radiusOf(xyz);
const camZ = cameraDistance(radius);

describe("sway", () => {
  it("drifts within a bounded range around the resting pose: never a full turn", () => {
    let lo = Infinity;
    let hi = -Infinity;
    let prev = sway(0);
    for (let t = 0; t <= 900; t += 0.05) {
      const s = sway(t);
      expect(Math.abs(s.rotY - POSE.rotY)).toBeLessThanOrEqual(SWAY.y + 1e-9);
      expect(Math.abs(s.rotX - POSE.rotX)).toBeLessThanOrEqual(SWAY.x + 1e-9);
      // Slow and continuous: well under a hundredth of a radian per 50 ms.
      expect(Math.abs(s.rotY - prev.rotY)).toBeLessThan(0.01);
      expect(Math.abs(s.rotX - prev.rotX)).toBeLessThan(0.01);
      lo = Math.min(lo, s.rotY);
      hi = Math.max(hi, s.rotY);
      prev = s;
    }
    expect(hi - lo).toBeGreaterThan(SWAY.y); // it does move
    expect(hi - lo + 2 * PARALLAX.y).toBeLessThan(Math.PI / 2); // and never turns the cloud side-on, let alone around
  });
});

describe("wobble", () => {
  it("moves each point a little, smoothly, out of step with its neighbours", () => {
    for (const seed of [0, 0.13, 0.5, 0.97]) {
      let prev = wobble(seed, 0);
      for (let t = 0; t < 120; t += 0.05) {
        const w = wobble(seed, t);
        for (let k = 0; k < 3; k++) {
          expect(Math.abs(w[k])).toBeLessThanOrEqual(WOBBLE + 1e-9);
          expect(Math.abs(w[k] - prev[k])).toBeLessThan(WOBBLE / 10);
        }
        prev = w;
      }
    }
    expect(wobble(0.1, 3)).not.toEqual(wobble(0.6, 3));
  });
});

describe("project", () => {
  it("uses the same camera as the share card's projection", () => {
    for (const [x, y, z] of [
      [0, 0, 0],
      [0.5, -0.3, 0.8],
      [-1, 1, -1],
    ])
      for (const [rx, ry] of [
        [0, 0],
        [0.38, 0.6],
        [-0.2, 2],
      ]) {
        const a = projectPoint(x, y, z, rx, ry, camZ, 400, 400);
        const b = project(x, y, z, rx, ry, camZ, { cx: 200, cy: 200, s: 400 });
        expect(b.x).toBeCloseTo(a.x, 6);
        expect(b.y).toBeCloseTo(a.y, 6);
        expect(b.depth).toBeCloseTo(a.depth, 6);
      }
  });
});

describe("depthCue", () => {
  it("draws nearer points larger and brighter", () => {
    const near = depthCue(camZ - radius, camZ, radius);
    const mid = depthCue(camZ, camZ, radius);
    const far = depthCue(camZ + radius, camZ, radius);
    expect(near.k).toBeGreaterThan(mid.k);
    expect(mid.k).toBeGreaterThan(far.k);
    expect(mid.k).toBeCloseTo(1, 6);
    expect(near.alpha).toBe(1);
    expect(far.alpha).toBeLessThan(near.alpha);
    expect(far.alpha).toBeGreaterThan(0.2);
  });
});

describe("edgeFade", () => {
  const fade = { left: 0.3, right: 0.1, top: 0.1, bottom: 0.2 };
  it("is 1 inside, 0 on every edge, and rises monotonically from the edges", () => {
    expect(edgeFade(500, 500, 1000, 1000, fade)).toBe(1);
    for (const [x, y] of [
      [0, 500],
      [1000, 500],
      [500, 0],
      [500, 1000],
    ])
      expect(edgeFade(x, y, 1000, 1000, fade)).toBe(0);
    let prev = 0;
    for (let x = 0; x <= 300; x += 10) {
      const v = edgeFade(x, 500, 1000, 1000, fade);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(edgeFade(-20, 500, 1000, 1000, fade)).toBe(0);
  });

  it("a zero-width fade leaves that edge sharp", () => {
    expect(edgeFade(1, 500, 1000, 1000, { left: 0, right: 0, top: 0, bottom: 0 })).toBe(1);
  });
});

describe("fitFrame", () => {
  const ext = extent(xyz, camZ);
  // Canvas and focal square of the hero at the widths the field is laid out for (measured in the browser).
  const cases = [
    { name: "1440 desktop", w: 860, h: 780, focus: { x: 470, y: 360, size: 520 } },
    { name: "1024 desktop, narrow gutter", w: 640, h: 700, focus: { x: 360, y: 320, size: 440 } },
    { name: "390 phone, behind the headline", w: 390, h: 520, focus: { x: 250, y: 230, size: 420 } },
  ];
  for (const c of cases)
    it(`keeps every point, halo included, inside the canvas at any pose (${c.name})`, () => {
      const frame = fitFrame(c.w, c.h, c.focus, ext, haloPx(c.focus.size));
      expect(frame.s).toBeGreaterThan(c.focus.size * 0.5);
      let worst = -Infinity;
      for (const rx of [-1, -0.5, 0, 0.5, 1])
        for (const ry of [-1, -0.5, 0, 0.5, 1])
          for (let t = 0; t < 120; t += 1.5) {
            const s = sway(t);
            const rotX = s.rotX + rx * PARALLAX.x;
            const rotY = s.rotY + ry * PARALLAX.y;
            for (let i = 0; i < items.length; i++) {
              const [x, y, z] = items[i].p;
              // Worst case wobble: pushed outwards on every axis.
              const p = project(x + Math.sign(x) * WOBBLE, y + Math.sign(y) * WOBBLE, z + Math.sign(z) * WOBBLE, rotX, rotY, camZ, frame);
              const r = haloPx(c.focus.size) * depthCue(p.depth, camZ, radius).k;
              worst = Math.max(worst, -(p.x - r), p.x + r - c.w, -(p.y - r), p.y + r - c.h);
            }
          }
      expect(worst).toBeLessThanOrEqual(0);
    });
});
