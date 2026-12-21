// Count-up for [data-count] values that are still below the fold at init. The rendered text is the truth: it stays in
// the DOM for assistive tech (visually hidden) while an aria-hidden twin counts from 0, and the last frame restores
// the original string exactly ("98%", "$100K+", "1,234").
import { add, belowNow, easeOut, type Below } from "./loop.ts";

export const FOLD = "[data-count]";

const DURATION = 1200;

interface Count {
  el: HTMLElement;
  text: string;
  shown: HTMLElement;
  render: (v: number) => string;
}

function arm(el: HTMLElement): Count | null {
  const text = el.textContent ?? "";
  const target = Number(el.dataset.count);
  const m = /\d[\d,]*/.exec(text);
  if (!m || !Number.isFinite(target)) return null;
  const pre = text.slice(0, m.index);
  const post = text.slice(m.index + m[0].length);
  const grouped = m[0].includes(",");
  const render = (v: number) => pre + (grouped ? v.toLocaleString("en-US") : String(v)) + post;
  const real = document.createElement("span");
  real.className = "sr-only";
  real.textContent = text;
  const shown = document.createElement("span");
  shown.setAttribute("aria-hidden", "true");
  shown.textContent = render(0);
  el.replaceChildren(real, shown);
  return { el, text, shown, render };
}

export function init(root: Document, below: Below = belowNow): () => void {
  const armed = new Map<Element, Count>();
  for (const el of [...root.querySelectorAll<HTMLElement>(FOLD)].filter(below)) {
    const c = arm(el as HTMLElement);
    if (c) armed.set(el, c);
  }
  if (!armed.size) return () => {};
  const all = [...armed.values()];
  let live = true;

  const run = (c: Count) => {
    const target = Number(c.el.dataset.count);
    let t0 = 0;
    add((now) => {
      if (!live) return false;
      t0 ||= now;
      const p = Math.min(1, (now - t0) / DURATION);
      if (p < 1) {
        c.shown.textContent = c.render(Math.round(target * easeOut(p)));
        return true;
      }
      c.el.textContent = c.text;
      return false;
    });
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const c = armed.get(e.target);
        if (!e.isIntersecting || !c) continue;
        armed.delete(e.target);
        io.unobserve(e.target);
        run(c);
      }
    },
    { threshold: 0.6 },
  );
  for (const el of armed.keys()) io.observe(el);
  return () => {
    live = false;
    io.disconnect();
    for (const c of all) c.el.textContent = c.text;
    armed.clear();
  };
}
