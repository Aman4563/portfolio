// Staggered reveals for the children of [data-reveal]: they fade in, rise and come into focus (a slight blur),
// one after another in reading order. data-reveal="slide" slides rows in from the left instead; data-reveal="chip"
// is a shorter rise with a quicker stagger, for small items. Only children still below the fold at init get the start
// state (the server HTML never hides anything), and focus or print shows them at once.
import { belowNow, type Below } from "./loop.ts";
import { staggerDelays } from "./schedule.ts";

const STEP: Record<string, number> = { "": 75, slide: 70, chip: 60 }; // ms between siblings that enter together
const MAX_STEPS = 8;

export const FOLD = "[data-reveal] > *";

const variant = (el: Element) => el.parentElement?.getAttribute("data-reveal") ?? "";

export function init(root: Document, below: Below = belowNow): () => void {
  const kids = [...root.querySelectorAll(FOLD)];
  const pending = new Set(kids.filter(below));
  if (!pending.size) return () => {};

  const settle = (el: Element) => {
    el.classList.remove("rv", "rv-in", "rv-slide", "rv-chip");
    (el as HTMLElement).style.removeProperty("--rv-delay");
  };
  const show = (el: Element, delay: number) => {
    if (!pending.delete(el)) return;
    io.unobserve(el);
    (el as HTMLElement).style.setProperty("--rv-delay", `${delay}ms`);
    el.classList.add("rv-in");
    // Back to the plain server markup once the rise is over (the timer covers a transition that never ran).
    const timer = setTimeout(() => settle(el), delay + 1400);
    el.addEventListener("transitionend", function done(e) {
      if (e.target !== el || (e as TransitionEvent).propertyName !== "transform") return;
      el.removeEventListener("transitionend", done);
      clearTimeout(timer);
      settle(el);
    });
  };
  const io = new IntersectionObserver(
    (entries) => {
      // The entry rects come with the observation, so ordering them costs no layout.
      const entering = entries.filter((e) => e.isIntersecting && pending.has(e.target));
      // A step of 1 gives each item's (capped) place in its container's order; the container's variant sets the pace.
      const places = staggerDelays(
        entering.map((e) => ({ group: e.target.parentElement, top: e.boundingClientRect.top, left: e.boundingClientRect.left })),
        1,
        MAX_STEPS,
      );
      entering.forEach((e, i) => show(e.target, places[i] * (STEP[variant(e.target)] ?? STEP[""])));
    },
    { rootMargin: "0px 0px -10% 0px" },
  );
  for (const el of pending) {
    el.classList.add("rv");
    const v = variant(el);
    if (v) el.classList.add(`rv-${v}`);
    io.observe(el);
  }
  // Never leave focused or printed content invisible.
  const onFocus = (e: FocusEvent) => {
    for (const el of pending) if (el.contains(e.target as Node)) show(el, 0);
  };
  const onPrint = () => [...pending].forEach((el) => show(el, 0));
  root.addEventListener("focusin", onFocus);
  addEventListener("beforeprint", onPrint);
  return () => {
    io.disconnect();
    root.removeEventListener("focusin", onFocus);
    removeEventListener("beforeprint", onPrint);
    for (const el of kids) settle(el);
    pending.clear();
  };
}
