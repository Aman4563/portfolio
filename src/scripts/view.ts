// Shared timing: when things run, and how the page travels.
import { flat } from "./env.ts";

/** Runs `on` while el is on screen and the tab is visible, and `off` when it is not. */
export function during(el: Element, on: () => void, off: () => void, threshold = 0.2) {
  let seen = false;
  let running = false;
  const set = () => {
    const next = seen && !document.hidden;
    if (next === running) return;
    running = next;
    if (next) on();
    else off();
  };
  new IntersectionObserver(
    (e) => {
      seen = e.at(-1)!.isIntersecting;
      set();
    },
    { threshold },
  ).observe(el);
  document.addEventListener("visibilitychange", set);
}

/** Tells when a good part of el is on screen, or when it reaches the middle: on a short or zoomed screen, 35% of it may never fit. */
function seen(el: Element, on: () => void, off: () => void = () => {}): () => void {
  const part = new IntersectionObserver(
    (e) => {
      const x = e.at(-1)!;
      if (x.intersectionRatio >= 0.35) on();
      else if (!x.isIntersecting) off();
    },
    { threshold: [0, 0.35] },
  );
  const middle = new IntersectionObserver((e) => e.at(-1)!.isIntersecting && on(), { rootMargin: "-50% 0px -50% 0px" });
  part.observe(el);
  middle.observe(el);
  return () => {
    part.disconnect();
    middle.disconnect();
  };
}

/** Runs f each time el comes into view after leaving it. `f(true)` asks for the finished state at once. */
export function again(el: Element, f: (now: boolean) => void) {
  if (flat) return f(true);
  let armed = true;
  seen(
    el,
    () => {
      if (!armed) return;
      armed = false;
      f(false);
    },
    () => (armed = true),
  );
}

/** Runs f once, when a good part of el is first on screen. */
export function once(el: Element, f: () => void) {
  let done = false;
  const stop = seen(el, () => {
    if (done) return;
    done = true;
    stop();
    f();
  });
}

/** Runs f once, when el first comes close to the screen. */
export function near(el: Element, f: () => void, margin = "600px") {
  const o = new IntersectionObserver(
    (e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      o.disconnect();
      f();
    },
    { rootMargin: margin },
  );
  o.observe(el);
}

/** A drawing loop that stops itself. */
export function loop(draw: (t: number) => void) {
  let id = 0;
  const step = (t: number) => {
    draw(t);
    id = requestAnimationFrame(step);
  };
  return {
    start: () => {
      cancelAnimationFrame(id);
      id = requestAnimationFrame(step);
    },
    stop: () => cancelAnimationFrame(id),
  };
}

/** Smooth travel for the menu, in-page links and "Back to top". Any scroll by the visitor stops it. */
export function travel() {
  let id = 0;
  const stop = () => {
    cancelAnimationFrame(id);
    id = 0;
  };
  for (const t of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(t, stop, { passive: true });
  const ease = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);

  const go = (to: () => number, ms: number) => {
    stop();
    const from = scrollY;
    const distance = to() - from;
    const t0 = performance.now();
    if (flat || Math.abs(distance) < 4) return scrollTo(0, to());
    id = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      scrollTo(0, k < 1 ? from + distance * ease(k) : to());
      if (k < 1) id = requestAnimationFrame(step);
    });
  };

  document.addEventListener("click", (v) => {
    const a = (v.target as Element).closest<HTMLElement>('a[href^="#"],[data-to]');
    if (!a || v.metaKey || v.ctrlKey || v.shiftKey) return;
    const hash = a.dataset.to ?? a.getAttribute("href")!;
    const el = document.querySelector<HTMLElement>(hash);
    if (!el) return;
    v.preventDefault();
    const top = hash === "#hero";
    // The styles say how far below the top each part stops, so a link and the browser itself stop at the same place.
    const gap = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + parseFloat(getComputedStyle(el).scrollMarginTop);
    const y = () => (top ? 0 : Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, el.getBoundingClientRect().top + scrollY - gap)));
    go(y, Math.min(1500, 500 + Math.abs(y() - scrollY) * 0.11));
    if (!hash.startsWith("#r-")) history.replaceState(null, "", top ? location.pathname + location.search : hash);
    const focus = top ? document.querySelector<HTMLElement>(".me")! : el;
    if (!focus.matches("a,button")) focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
  });
}
