import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { START_VIEW, cameraDistance, pointPx, projectPoint, radiusOf } from "../../src/scripts/galaxy-scene";

const items = JSON.parse(readFileSync("public/galaxy.json", "utf8")).items as { p: number[] }[];
const xyz = Float32Array.from(items.flatMap((i) => i.p));

// The hero field's own framing is pinned in tests/unit/field-view.test.ts; this camera also draws the share card.
describe("embedding camera", () => {
  it("keeps every point inside a square stage at any turn (the share card is a 380 px square at START_VIEW)", () => {
    const camZ = cameraDistance(radiusOf(xyz));
    for (const size of [380, 520])
      for (const rotX of [-1.3, 0, START_VIEW.rotX, 1.3])
        for (let deg = 0; deg < 360; deg += 2) {
          let worst = -Infinity;
          for (const [x, y, z] of items.map((i) => i.p)) {
            const s = projectPoint(x, y, z, rotX, (deg * Math.PI) / 180, camZ, size, size);
            const r = (pointPx(size) * camZ) / s.depth / 2;
            worst = Math.max(worst, -(s.x - r), s.x + r - size, -(s.y - r), s.y + r - size);
          }
          expect(worst).toBeLessThanOrEqual(0);
        }
  });
});
