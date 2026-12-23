// Plays each tile once, when it is first seen: the figure counts up, and the picture runs through. Then both rest on the
// finished state, which is what the page holds from the start.
import { all, flat, one } from "./env.ts";
import { once } from "./view.ts";

const COUNT = 1300;
const DRAW = 1900;
const LONGEST = 3200; // the slowest picture, with a margin

export function results(root: Element) {
  if (flat) return;
  for (const tile of all(root, ".bt")) {
    const figure = one(tile, "[data-n]");
    const n = Number(figure.textContent);
    // Each line is drawn with its dot at the tip. The dots follow the lines in the page, in the same order.
    const dots = all<SVGCircleElement>(tile, ".mv");
    const lines = all<SVGPathElement>(tile, ".dr").map((line, i) => ({ line, dot: dots[i], length: line.getTotalLength() }));
    const count = (t: number) => {
      const k = 1 - (1 - Math.min(1, t / COUNT)) ** 3;
      figure.textContent = String(Math.round(n * k));
    };
    const draw = (t: number) => {
      const k = Math.min(1, t / DRAW);
      const drawn = k * k * (3 - 2 * k);
      for (const { line, dot, length } of lines) {
        const tip = line.getPointAtLength(length * drawn);
        line.style.strokeDashoffset = String(1 - drawn);
        dot.setAttribute("cx", String(tip.x));
        dot.setAttribute("cy", String(tip.y));
      }
    };
    count(0);
    draw(0);
    tile.classList.add("wait");
    once(tile, () => run(count, COUNT));
    // The picture is at the foot of its tile, so it waits until it can be seen itself.
    once(one(tile, ".pic"), () => {
      tile.classList.replace("wait", "play");
      run(draw, LONGEST, () => tile.classList.remove("play"));
    });
  }
}

/** Calls f with the time since the start, up to the end, and then `done`. */
function run(f: (t: number) => void, end: number, done?: () => void) {
  const t0 = performance.now();
  requestAnimationFrame(function step(t) {
    const age = Math.max(0, t - t0);
    f(age);
    if (age < end) requestAnimationFrame(step);
    else done?.();
  });
}
