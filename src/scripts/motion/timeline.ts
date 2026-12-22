// The experience timeline draws its line with the scroll: a blue line (the list's ::before, scaled by --tl-p) grows
// down the grey track to wherever a reading line 62% down the viewport has reached, with a glowing head at its tip,
// and each role's dot lights as the line passes it. It is a function of the scroll position, so scrolling back
// undraws it. Only a timeline still below the fold at init is taken over; work happens only on scroll, on the shared
// loop, while the timeline is near the viewport.
import { add, belowNow, type Below } from "./loop.ts";
import { drawProgress, litCount } from "./schedule.ts";

export const FOLD = "[data-timeline]";
const ANCHOR = 0.62; // the reading line, as a share of the viewport height

function drive(list: HTMLElement): () => void {
  const items = [...list.children] as HTMLElement[];
  let dots: number[] = [];
  let height = -1; // not measured yet
  let lit = -1;
  let queued = false;
  let near = false;
  list.classList.add("tl-live");
  const measure = () => {
    height = list.offsetHeight;
    // Each dot's centre down the list: the item's offset (the list is its offset parent) plus the dot's own centre.
    dots = items.map((li) => li.offsetTop + 11.5);
    list.style.setProperty("--tl-h", String(height));
  };
  const update = () => {
    queued = false;
    if (height < 0) measure(); // first time near: measured here, on the loop, not at start
    const p = drawProgress(list.getBoundingClientRect().top, height, innerHeight * ANCHOR);
    list.style.setProperty("--tl-p", p.toFixed(4));
    const n = litCount(dots, p * height);
    if (n !== lit) {
      lit = n;
      items.forEach((li, i) => li.classList.toggle("tl-lit", i < n));
    }
    return false;
  };
  const onScroll = () => {
    if (queued || !near) return;
    queued = true;
    add(update);
  };
  const onResize = () => {
    height = -1;
    onScroll();
  };
  // Listen to the scroll only while the list is within a screen of the viewport.
  const io = new IntersectionObserver(
    ([e]) => {
      near = e.isIntersecting;
      if (near) onScroll();
    },
    { rootMargin: "100% 0px 100% 0px" },
  );
  io.observe(list);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onResize, { passive: true });
  return () => {
    io.disconnect();
    removeEventListener("scroll", onScroll);
    removeEventListener("resize", onResize);
    list.classList.remove("tl-live");
    list.style.removeProperty("--tl-p");
    list.style.removeProperty("--tl-h");
    for (const li of items) li.classList.remove("tl-lit");
    // A lit dot goes back to plain at once, without its fade.
    for (const a of list.getAnimations({ subtree: true }))
      if (a instanceof CSSTransition && items.includes((a.effect as KeyframeEffect | null)?.target as HTMLElement)) a.cancel();
  };
}

export function init(root: Document, below: Below = belowNow): () => void {
  const offs = [...root.querySelectorAll<HTMLElement>(FOLD)].filter(below).map(drive);
  return () => offs.forEach((f) => f());
}
