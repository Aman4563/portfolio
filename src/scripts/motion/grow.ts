// The language bar fills left to right when it first scrolls into view: each segment grows from its left edge as the
// one before it completes, so the bar reads as one eased sweep. Only a bar still below the fold at init waits
// (.gr-wait holds its segments at zero width until then); transform only, so the layout never moves.
import { belowNow, type Below } from "./loop.ts";
import { fillSchedule } from "./schedule.ts";

export const FOLD = "[data-grow]";
const TOTAL = 1100; // ms for the whole bar

export function init(root: Document, below: Below = belowNow): () => void {
  const bars = [...root.querySelectorAll<HTMLElement>(FOLD)].filter(below);
  if (!bars.length) return () => {};
  const running = new Set<Animation>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const segs = [...e.target.children] as HTMLElement[];
        // Widths as laid out (each segment has a minimum width, so these beat the flex shares).
        const plan = fillSchedule(segs.map((s) => s.offsetWidth), TOTAL);
        segs.forEach((s, i) => {
          const a = s.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
            duration: Math.max(1, plan[i].duration),
            delay: plan[i].delay,
            easing: "linear",
            fill: "backwards",
          });
          running.add(a);
          a.onfinish = () => running.delete(a);
        });
        e.target.classList.remove("gr-wait");
      }
    },
    { threshold: 0.9, rootMargin: "0px 0px -8% 0px" },
  );
  for (const b of bars) {
    b.classList.add("gr-wait");
    io.observe(b);
  }
  const finishAll = () => {
    for (const a of running) a.finish();
    for (const b of bars) b.classList.remove("gr-wait");
  };
  addEventListener("beforeprint", finishAll);
  return () => {
    io.disconnect();
    removeEventListener("beforeprint", finishAll);
    for (const a of running) a.cancel();
    running.clear();
    for (const b of bars) b.classList.remove("gr-wait");
  };
}
