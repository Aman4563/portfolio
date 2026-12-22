// The background's cursor spotlight: a soft window onto a brighter copy of the dot grid that follows a fine pointer.
// It moves by transform only: the window (.bg-spot, masked to a soft disc) is translated to the pointer and its grid
// (.bg-spot-grid) back by the same amount, so the lit dots stay locked to the page's own grid. Frames run only while
// it eases toward the pointer, never in a hidden tab; reduced motion (also switched on mid-session) removes it.
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import { finePointer } from "../scripts/motion/pointer.ts";

const TAU = 110; // ms: easing time constant

export function initBackdrop(root: Document): () => void {
  if (prefersReducedMotion() || !finePointer()) return () => {};
  const spot = root.querySelector<HTMLElement>("[data-bg-spot]");
  const grid = spot?.firstElementChild as HTMLElement | null;
  if (!spot || !grid) return () => {};
  const half = spot.offsetWidth / 2;
  let x = 0;
  let y = 0;
  let tx = 0;
  let ty = 0;
  let lit = false;
  let frame = 0;
  let last = 0;

  const apply = () => {
    spot.style.transform = `translate3d(${(x - half).toFixed(1)}px, ${(y - half).toFixed(1)}px, 0)`;
    grid.style.transform = `translate3d(${(half - x).toFixed(1)}px, ${(half - y).toFixed(1)}px, 0)`;
  };
  const tick = (now: number) => {
    frame = 0;
    const k = last ? 1 - Math.exp(-Math.min(now - last, 64) / TAU) : 0.3;
    last = now;
    x += (tx - x) * k;
    y += (ty - y) * k;
    const done = Math.abs(tx - x) < 0.3 && Math.abs(ty - y) < 0.3;
    if (done) [x, y] = [tx, ty];
    apply();
    if (!done && !root.hidden) frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (!frame && !root.hidden) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    tx = e.clientX;
    ty = e.clientY;
    if (!lit) {
      lit = true;
      [x, y] = [tx, ty]; // appear under the pointer, then follow
      apply();
      spot.classList.add("is-lit");
      return;
    }
    wake();
  };
  const out = (e: PointerEvent) => {
    if (e.relatedTarget) return; // still inside the page
    lit = false;
    spot.classList.remove("is-lit");
  };
  const onVisibility = () => {
    if (root.hidden && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const cleanup = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    root.removeEventListener("pointermove", move);
    root.removeEventListener("pointerout", out);
    root.removeEventListener("visibilitychange", onVisibility);
    reduce.removeEventListener("change", onReduce);
    spot.classList.remove("is-lit");
    spot.style.removeProperty("transform");
    grid.style.removeProperty("transform");
  };
  const onReduce = () => reduce.matches && cleanup();
  root.addEventListener("pointermove", move, { passive: true });
  root.addEventListener("pointerout", out);
  root.addEventListener("visibilitychange", onVisibility);
  reduce.addEventListener("change", onReduce);
  return cleanup;
}
