// Magnetic primary buttons: while a fine pointer is over one, it leans toward the pointer by at most 6 px, using the
// individual `translate` property so it composes with any hover transform. It eases back when the pointer leaves.
import { add, follow } from "./loop.ts";
import { finePointer } from "./pointer.ts";

const MAX = 6;
const TAU = 80; // ms

function attract(el: HTMLElement): () => void {
  let x = 0, y = 0, tx = 0, ty = 0;
  let running = false;
  let last = 0;
  let centre: { x: number; y: number; w: number; h: number } | null = null;
  const step = (now: number) => {
    const k = last ? follow(now - last, TAU) : 0.2;
    last = now;
    x += (tx - x) * k;
    y += (ty - y) * k;
    const done = Math.abs(tx - x) < 0.05 && Math.abs(ty - y) < 0.05;
    if (done) [x, y] = [tx, ty];
    el.style.translate = x === 0 && y === 0 ? "" : `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    running = !done;
    return running;
  };
  const kick = () => {
    if (!running) {
      running = true;
      last = 0;
      add(step);
    }
  };
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    if (!centre) {
      const r = el.getBoundingClientRect(); // includes the current offset, which is taken back out
      centre = { x: r.left + r.width / 2 - x, y: r.top + r.height / 2 - y, w: r.width / 2, h: r.height / 2 };
    }
    const nx = clamp((e.clientX - centre.x) / centre.w);
    const ny = clamp((e.clientY - centre.y) / centre.h);
    const k = MAX / Math.max(1, Math.hypot(nx, ny)); // the pull never exceeds MAX in any direction
    tx = nx * k;
    ty = ny * k;
    kick();
  };
  const leave = () => {
    centre = null;
    tx = ty = 0;
    kick();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerleave", leave);
  return () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerleave", leave);
    el.style.translate = "";
  };
}

export function init(root: Document): () => void {
  if (!finePointer()) return () => {};
  const offs = [...root.querySelectorAll<HTMLElement>("[data-magnetic]")].map(attract);
  return () => offs.forEach((f) => f());
}
