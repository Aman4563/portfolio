// The faint signal traces behind each section are server-rendered fully drawn. Those still below the fold at init are
// wound back, then drawn left to right when their section enters view and faded to their resting strength. The draw
// is a wipe made of two opposite translations (outer box clips, inner box holds the curve in place), so it runs on
// the compositor; the curve is a function of x, so the wipe draws it like a pen.
import { belowNow, type Below } from "./loop.ts";

export const FOLD = ".section"; // a trace waits when its section starts below the fold

export function init(root: Document, below: Below = belowNow): () => void {
  const traces = [...root.querySelectorAll<HTMLElement>(".section > .trace")].filter((t) => below(t.parentElement!));
  if (!traces.length) return () => {};
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const t = e.target.querySelector<HTMLElement>(":scope > .trace")!;
        io.unobserve(e.target);
        t.classList.add("is-drawing");
        t.classList.remove("is-pending");
        t.addEventListener("animationend", () => t.classList.remove("is-drawing"), { once: true });
      }
    },
    { rootMargin: "0px 0px -15% 0px" },
  );
  for (const t of traces) {
    t.classList.add("is-pending");
    io.observe(t.parentElement!);
  }
  return () => {
    io.disconnect();
    for (const t of traces) {
      t.classList.remove("is-pending", "is-drawing");
      // A wipe in flight would otherwise run its course.
      for (const a of t.getAnimations({ subtree: true })) a.cancel();
    }
  };
}
