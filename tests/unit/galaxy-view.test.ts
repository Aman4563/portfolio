import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_TILT, cameraDistance, pointPx, projectPoint, radiusOf } from "../../src/scripts/galaxy-scene";

const items = JSON.parse(readFileSync("public/galaxy.json", "utf8")).items as { p: number[] }[];
const xyz = Float32Array.from(items.flatMap((i) => i.p));

describe("galaxy camera", () => {
  // Stage sizes measured in the browser: the desktop Knowledge map block (1280 and 1440 px) and a 390 px phone.
  for (const [w, h] of [
    [518, 421],
    [348, 218],
  ]) {
    it(`keeps every point (hovered size included) inside a ${w}x${h} stage at any rotation`, () => {
      const camZ = cameraDistance(radiusOf(xyz));
      let worst = -Infinity;
      for (const rotX of [-MAX_TILT, 0, 0.38, MAX_TILT])
        for (let deg = 0; deg < 360; deg += 2)
          for (let i = 0; i < items.length; i++) {
            const [x, y, z] = items[i].p;
            const s = projectPoint(x, y, z, rotX, (deg * Math.PI) / 180, camZ, w, h);
            const r = ((pointPx(h) * camZ) / s.depth / 2) * 2; // a hovered point doubles
            worst = Math.max(worst, -(s.x - r), s.x + r - w, -(s.y - r), s.y + r - h);
          }
      expect(worst).toBeLessThanOrEqual(0);
    });
  }
});
