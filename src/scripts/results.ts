// Counts each figure up and keeps its picture moving while the tile is on screen.
import { all, flat, one } from "./env.ts";
import { again, during } from "./view.ts";

export function results(root: Element) {
  for (const tile of all(root, ".bt")) {
    const figure = one(tile, "[data-n]");
    const n = Number(figure.textContent);
    const svg = one<SVGSVGElement>(tile, "svg");
    svg.pauseAnimations();
    again(tile, (now) => {
      tile.classList.add("in");
      if (now) return;
      const t0 = performance.now();
      requestAnimationFrame(function step(t) {
        const k = Math.min(1, Math.max(0, (t - t0) / 1300));
        figure.textContent = String(Math.round(n * (1 - (1 - k) ** 3)));
        if (k < 1) requestAnimationFrame(step);
      });
    });
    if (flat) continue;
    during(
      tile,
      () => {
        tile.classList.add("run");
        svg.unpauseAnimations();
      },
      () => {
        tile.classList.remove("run");
        svg.pauseAnimations();
      },
    );
  }
}
