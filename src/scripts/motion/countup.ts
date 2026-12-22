// Count-up for [data-count] values that are still below the fold at init. The element's text is never changed, so a
// screen reader, a copy, a reader view or a printout always gets the real value ("98%", "$100K+", "1,234"). While it
// counts, that text is wrapped and made invisible (opacity, so it stays in the accessibility tree) under an
// aria-hidden twin that shows the running number as CSS generated content (attr(data-shown)), which is never part of
// the DOM text. The twin goes on only as the stat nears the viewport, and comes off when the count ends, before
// printing, and on cleanup.
import { add, belowNow, easeOut, type Below } from "./loop.ts";

export const FOLD = "[data-count]";
const DURATION = 1200;

interface Count {
  el: HTMLElement;
  text: string;
  target: number;
  render: (v: number) => string;
  twin: HTMLElement | null;
  done: boolean;
}

function parse(el: HTMLElement): Count | null {
  const text = el.textContent ?? "";
  const target = Number(el.dataset.count);
  const m = /\d[\d,]*/.exec(text);
  if (!m || !Number.isFinite(target)) return null;
  const pre = text.slice(0, m.index);
  const post = text.slice(m.index + m[0].length);
  const grouped = m[0].includes(",");
  const render = (v: number) => pre + (grouped ? v.toLocaleString("en-US") : String(v)) + post;
  return { el, text, target, render, twin: null, done: false };
}

/** Puts the twin on, showing 0, with the real text held invisibly in place underneath. */
function cover(c: Count) {
  if (c.twin || c.done) return;
  const real = document.createElement("span");
  real.className = "count-real";
  real.append(...c.el.childNodes);
  const twin = document.createElement("span");
  twin.className = "count-twin";
  twin.setAttribute("aria-hidden", "true");
  twin.dataset.shown = c.render(0);
  c.el.append(real, twin);
  c.el.classList.add("counting");
  c.twin = twin;
}

/** Ends the count: back to exactly the server text. */
function finish(c: Count) {
  c.done = true;
  if (!c.twin) return;
  c.twin = null;
  c.el.classList.remove("counting");
  c.el.textContent = c.text;
}

export function init(root: Document, below: Below = belowNow): () => void {
  const armed = new Map<Element, Count>();
  for (const el of [...root.querySelectorAll<HTMLElement>(FOLD)].filter(below)) {
    const c = parse(el);
    if (c) armed.set(el, c);
  }
  if (!armed.size) return () => {};
  const all = [...armed.values()];

  const run = (c: Count) => {
    cover(c);
    let t0 = 0;
    add((now) => {
      if (c.done) return false;
      t0 ||= now;
      const p = Math.min(1, (now - t0) / DURATION);
      if (p < 1) {
        c.twin!.dataset.shown = c.render(Math.round(c.target * easeOut(p)));
        return true;
      }
      finish(c);
      return false;
    });
  };
  // Half a screen before a stat scrolls in, its twin goes on at 0; once most of it is in view, it counts.
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        near.unobserve(e.target);
        const c = armed.get(e.target);
        if (c) cover(c);
      }
    },
    { rootMargin: "0px 0px 50% 0px" },
  );
  const start = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const c = armed.get(e.target);
        if (!e.isIntersecting || !c) continue;
        armed.delete(e.target);
        start.unobserve(e.target);
        near.unobserve(e.target);
        run(c);
      }
    },
    { threshold: 0.6 },
  );
  for (const el of armed.keys()) {
    near.observe(el);
    start.observe(el);
  }
  // A printout shows the real values, never a count in flight.
  const onPrint = () => all.forEach(finish);
  addEventListener("beforeprint", onPrint);
  return () => {
    near.disconnect();
    start.disconnect();
    removeEventListener("beforeprint", onPrint);
    all.forEach(finish);
    armed.clear();
  };
}
