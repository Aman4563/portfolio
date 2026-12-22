// Lights the rail step for the section being read: the last section whose top has passed 40% of the viewport, or the
// last one at the very bottom of the page. Steps before it read as done, and the blue line grows to it. Work happens
// only on scroll, on the shared loop, and only while the rail is shown (1024 px and up).
import { add } from "./loop.ts";

export function init(root: Document): () => void {
  const rail = root.querySelector<HTMLElement>("nav.rail");
  if (!rail) return () => {};
  const links = [...rail.querySelectorAll<HTMLAnchorElement>("a[href^='#']")];
  const steps = links
    .map((a) => ({ a, el: root.getElementById(a.hash.slice(1)) }))
    .filter((s): s is { a: HTMLAnchorElement; el: HTMLElement } => s.el !== null);
  const fill = rail.querySelector<HTMLElement>(".rail-fill");
  const wide = matchMedia("(min-width: 1024px)");
  let current = -1;
  let queued = false;

  const update = () => {
    queued = false;
    const line = innerHeight * 0.4;
    const atEnd = scrollY + innerHeight >= root.documentElement.scrollHeight - 4;
    let k = 0;
    steps.forEach((s, i) => {
      if (s.el.getBoundingClientRect().top <= line) k = i;
    });
    if (atEnd) k = steps.length - 1;
    if (k === current) return false;
    current = k;
    steps.forEach((s, i) => {
      const li = s.a.parentElement!;
      li.classList.toggle("is-done", i < k);
      li.classList.toggle("is-current", i === k);
      if (i === k) s.a.setAttribute("aria-current", "location");
      else s.a.removeAttribute("aria-current");
    });
    if (fill) fill.style.transform = `scaleY(${steps.length > 1 ? k / (steps.length - 1) : 0})`;
    return false;
  };
  const onScroll = () => {
    if (queued || !wide.matches) return;
    queued = true;
    add(update);
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll, { passive: true });
  wide.addEventListener("change", onScroll);
  rail.classList.add("is-live");
  onScroll();
  return () => {
    removeEventListener("scroll", onScroll);
    removeEventListener("resize", onScroll);
    wide.removeEventListener("change", onScroll);
    rail.classList.remove("is-live");
    for (const s of steps) {
      s.a.removeAttribute("aria-current");
      s.a.parentElement!.classList.remove("is-done", "is-current");
    }
    if (fill) fill.style.transform = "";
  };
}
