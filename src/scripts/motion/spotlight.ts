// Run tiles under a fine pointer: a soft spotlight follows the pointer inside the tile (its ::before), the border lights
// up nearest the pointer (its ::after, src/styles/motion.css), the tile lifts (.is-lit) and tilts toward the pointer by
// at most MAX_TILT degrees. The pointer position goes to --mx/--my, eased on the shared loop; the tilt is an inline
// transform, eased in and out with it. A tile still rising into view (.rv) is not tilted, so the two never fight.
import { add, follow, remove } from "./loop.ts";
import { finePointer } from "./pointer.ts";
import { tiltAngles } from "./schedule.ts";

const TAU = 60; // ms, the pointer follow
const TILT_TAU = 140; // ms, the tilt easing in and out
const MAX_TILT = 3.5; // degrees

function track(tile: HTMLElement): () => void {
  // The tile's box as laid out, measured on entering (before it lifts or tilts), and the scroll offset then: a later
  // scroll moves it by exactly the scroll delta, so it never has to be measured mid-tilt.
  let box: { left: number; top: number; w: number; h: number; sx: number; sy: number } | null = null;
  let x = 0, y = 0, tx = 0, ty = 0;
  let k = 0; // tilt strength, 0 to 1
  let lit = false;
  let running = false;
  let last = 0;
  const set = () => {
    tile.style.setProperty("--mx", `${Math.round(x * 10) / 10}px`);
    tile.style.setProperty("--my", `${Math.round(y * 10) / 10}px`);
    if (!box || k < 0.002 || tile.classList.contains("rv")) {
      tile.style.removeProperty("transform");
      return;
    }
    const [rx, ry] = tiltAngles(x, y, box.w, box.h, MAX_TILT * k);
    tile.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
  };
  const step = (now: number) => {
    const dt = last ? now - last : 16;
    last = now;
    const f = follow(dt, TAU);
    x += (tx - x) * f;
    y += (ty - y) * f;
    const kt = lit ? 1 : 0;
    k += (kt - k) * follow(dt, TILT_TAU);
    const done = Math.abs(tx - x) < 0.5 && Math.abs(ty - y) < 0.5 && Math.abs(kt - k) < 0.002;
    if (done) [x, y, k] = [tx, ty, kt];
    set();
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
  const measure = () => {
    const r = tile.getBoundingClientRect();
    box = { left: r.left, top: r.top, w: r.width, h: r.height, sx: scrollX, sy: scrollY };
  };
  const target = (e: PointerEvent) => {
    if (!box) measure();
    tx = Math.round(e.clientX - (box!.left - (scrollX - box!.sx)));
    ty = Math.round(e.clientY - (box!.top - (scrollY - box!.sy)));
  };
  const forget = () => (box = null); // a resize can move the tile in the page
  const enter = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    measure();
    target(e);
    [x, y] = [tx, ty]; // appear under the pointer, then follow
    lit = true;
    set();
    tile.classList.add("is-lit");
    addEventListener("resize", forget, { passive: true });
    kick();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch" || !lit) return;
    target(e);
    kick();
  };
  const leave = () => {
    if (!lit) return;
    lit = false;
    tile.classList.remove("is-lit");
    removeEventListener("resize", forget);
    kick(); // eases the tilt back to flat
  };
  tile.addEventListener("pointerenter", enter);
  tile.addEventListener("pointermove", move);
  tile.addEventListener("pointerleave", leave);
  // Stopping (reduced motion switched on mid-session): flat and unlit at once, with no easing back and no transition
  // left running from the class change (the lift, the ring and the glow fading out).
  return () => {
    tile.removeEventListener("pointerenter", enter);
    tile.removeEventListener("pointermove", move);
    tile.removeEventListener("pointerleave", leave);
    removeEventListener("resize", forget);
    if (running) remove(step);
    running = lit = false;
    tile.classList.remove("is-lit");
    tile.style.removeProperty("--mx");
    tile.style.removeProperty("--my");
    tile.style.removeProperty("transform");
    for (const a of tile.getAnimations({ subtree: true })) if (a instanceof CSSTransition) a.cancel();
  };
}

export function init(root: Document): () => void {
  if (!finePointer()) return () => {};
  const offs = [...root.querySelectorAll<HTMLElement>("[data-spotlight]")].map(track);
  return () => offs.forEach((f) => f());
}
