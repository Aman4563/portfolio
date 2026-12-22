// The background grid's pointer light (.bg-spot in src/styles/global.css): a disc of brighter dots that follows a fine
// pointer, eased, moved by transform only. The disc's dots are shifted back by the remainder of a grid cell, so they
// sit exactly on the page's own dots. Frames run only while the disc is catching up; nothing runs for touch, under
// reduced motion (also when switched on mid-session), or while the tab is hidden.
import { cellOffset, ease } from "./spot-math.ts";

const CELL = 22; // px, the grid's background-size
const HALF = 260; // px, half the disc
const TAU = 90; // ms, easing time constant

export function initSpotlight(root: Document): () => void {
  const disc = root.querySelector<HTMLElement>("[data-bg-spot]");
  const dots = disc?.firstElementChild as HTMLElement | null;
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (!disc || !dots || !fine.matches) return () => {};
  let x = 0;
  let y = 0;
  let tx = 0;
  let ty = 0;
  let raf = 0;
  let last = 0;
  let on = false;
  const place = () => {
    disc.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    dots.style.transform = `translate3d(${cellOffset(x - HALF, CELL).toFixed(1)}px,${cellOffset(y - HALF, CELL).toFixed(1)}px,0)`;
  };
  const step = (now: number) => {
    raf = 0;
    const k = ease(last ? now - last : 16, TAU);
    last = now;
    x += (tx - x) * k;
    y += (ty - y) * k;
    if (Math.abs(tx - x) < 0.3 && Math.abs(ty - y) < 0.3) {
      x = tx;
      y = ty;
      last = 0;
    } else raf = requestAnimationFrame(step);
    place();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || reduce.matches || document.hidden) return;
    tx = e.clientX;
    ty = e.clientY;
    if (!on) {
      x = tx;
      y = ty;
      place();
      disc.classList.add("is-on");
      on = true;
    } else if (!raf) raf = requestAnimationFrame(step);
  };
  const off = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    on = false;
    disc.classList.remove("is-on");
  };
  const onReduce = () => reduce.matches && off();
  addEventListener("pointermove", move, { passive: true });
  root.documentElement.addEventListener("pointerleave", off);
  root.addEventListener("visibilitychange", off);
  reduce.addEventListener("change", onReduce);
  return () => {
    off();
    removeEventListener("pointermove", move);
    root.documentElement.removeEventListener("pointerleave", off);
    root.removeEventListener("visibilitychange", off);
    reduce.removeEventListener("change", onReduce);
  };
}
