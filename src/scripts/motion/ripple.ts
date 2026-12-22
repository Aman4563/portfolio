// The commit heatmap ripples in week by week, latest first, when it first scrolls into view: each day's square fades
// and grows into place, a column at a time. Latest first because that is the edge a phone shows (the scroller opens at
// its right end), so what is on screen fills at once. Only a heatmap still below the fold at init waits (.rp-wait hides
// its squares until then); the squares' fills and titles are never touched.
//
// The trigger is the heatmap's scroll box, not the SVG: on a narrow screen the SVG is wider than the viewport, so too
// little of it is ever visible to cross a threshold, and it would wait unseen for good.
//
// A year is about 365 squares. Each week's squares get their animations only as that week's turn comes (on the shared
// loop), so no frame has to start hundreds at once; each holds its end state until the whole ripple is over, and then
// the wait class and every animation go in the same frame, which changes nothing on screen.
import { add, belowNow, remove, type Task, type Below } from "./loop.ts";
import { columnDelays } from "./schedule.ts";

export const FOLD = "[data-ripple]";
const SPAN = 900; // ms from the first week to the last
const CELL = 420; // ms for one square
const EASE = "cubic-bezier(0.2, 0.75, 0.25, 1.15)"; // a touch of overshoot: each square settles like a drop

function ripple(svg: SVGSVGElement, done: () => void): { finish: () => void; cancel: () => void } {
  const cells = [...svg.querySelectorAll<SVGRectElement>("rect.hm-cell")];
  // The x attribute is the week column (no layout read); negated, the latest week comes first.
  const delays = columnDelays(cells.map((c) => -c.x.baseVal.value), SPAN);
  const order = cells.map((_, i) => i).sort((a, b) => delays[a] - delays[b]);
  const anims: Animation[] = [];
  let next = 0;
  let t0 = 0;
  svg.classList.add("rp-live");
  const end = () => {
    remove(task);
    svg.classList.remove("rp-wait", "rp-live");
    for (const a of anims) a.cancel();
    anims.length = 0;
    done();
  };
  const task: Task = (now) => {
    t0 ||= now;
    const t = now - t0;
    // Start every square whose turn comes before the next frame.
    while (next < order.length && delays[order[next]] <= t + 20) {
      const i = order[next++];
      anims.push(
        cells[i].animate(
          [
            { opacity: 0, transform: "scale(0.2)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: CELL, delay: Math.max(0, delays[i] - t), easing: EASE, fill: "both" },
        ),
      );
    }
    if (next < order.length || t < SPAN + CELL) return true;
    end();
    return false;
  };
  add(task);
  return {
    finish: end,
    cancel: () => {
      remove(task);
      for (const a of anims) a.cancel();
      svg.classList.remove("rp-wait", "rp-live");
    },
  };
}

export function init(root: Document, below: Below = belowNow): () => void {
  const maps = [...root.querySelectorAll<SVGSVGElement>(FOLD)].filter(below);
  if (!maps.length) return () => {};
  const running = new Map<Element, { finish: () => void; cancel: () => void }>();
  // Each heatmap's box on screen: its scroller (never wider than the viewport), or the SVG itself without one.
  const boxes = new Map<Element, SVGSVGElement>(maps.map((m) => [m.closest(".hm-scroll") ?? m, m]));
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const svg = boxes.get(e.target);
        if (!e.isIntersecting || !svg) continue;
        io.unobserve(e.target);
        running.set(svg, ripple(svg, () => running.delete(svg)));
      }
    },
    { threshold: 0.35, rootMargin: "0px 0px -8% 0px" },
  );
  for (const [box, m] of boxes) {
    m.classList.add("rp-wait");
    io.observe(box);
  }
  // Focus (the heatmap's scroll region takes it) or a printout shows every square at once.
  const showAll = () => {
    io.disconnect();
    for (const r of [...running.values()]) r.finish();
    for (const m of maps) m.classList.remove("rp-wait");
  };
  const onFocus = (e: FocusEvent) => {
    if (maps.some((m) => (e.target as Element).contains?.(m))) showAll();
  };
  root.addEventListener("focusin", onFocus);
  addEventListener("beforeprint", showAll);
  return () => {
    io.disconnect();
    root.removeEventListener("focusin", onFocus);
    removeEventListener("beforeprint", showAll);
    for (const r of running.values()) r.cancel();
    running.clear();
    for (const m of maps) m.classList.remove("rp-wait", "rp-live");
  };
}
