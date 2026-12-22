// Staggered fade-and-rise for the children of [data-reveal]. Only children still below the fold at init get the start
// state (the server HTML never hides anything), and focus or print shows them at once.
import { belowNow, type Below } from "./loop.ts";

const STEP = 70; // ms between siblings that enter together
const MAX_STEPS = 6;

export const FOLD = "[data-reveal] > *";

export function init(root: Document, below: Below = belowNow): () => void {
  const kids = [...root.querySelectorAll(FOLD)];
  const pending = new Set(kids.filter(below));
  if (!pending.size) return () => {};

  const settle = (el: Element) => {
    el.classList.remove("rv", "rv-in");
    (el as HTMLElement).style.removeProperty("--rv-delay");
  };
  const show = (el: Element, delay: number) => {
    if (!pending.delete(el)) return;
    io.unobserve(el);
    (el as HTMLElement).style.setProperty("--rv-delay", `${delay}ms`);
    el.classList.add("rv-in");
    // Back to the plain server markup once the rise is over (the timer covers a transition that never ran).
    const timer = setTimeout(() => settle(el), delay + 1200);
    el.addEventListener("transitionend", function done(e) {
      if (e.target !== el || (e as TransitionEvent).propertyName !== "transform") return;
      el.removeEventListener("transitionend", done);
      clearTimeout(timer);
      settle(el);
    });
  };
  const io = new IntersectionObserver(
    (entries) => {
      const shown = new Map<Element | null, number>(); // per container, how many entered in this batch
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const n = shown.get(e.target.parentElement) ?? 0;
        shown.set(e.target.parentElement, n + 1);
        show(e.target, Math.min(n, MAX_STEPS) * STEP);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  for (const el of pending) {
    el.classList.add("rv");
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
