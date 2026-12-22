// The background's cursor spotlight: a brighter copy of the dot grid, seen through a soft round mask that follows a
// fine pointer. Both moves are transforms (the mask box goes to the pointer, the grid inside goes the other way so
// its dots stay on the page grid), so it never repaints and never runs a loop: one frame per pointer move at most.
// Started with the motion layer (src/layouts/Base.astro), so never under reduced motion; it removes itself if
// reduced motion is turned on later.
const R = 260; // half the spotlight box (global.css .bg-spot)

export function initSpotlight(root: Document): () => void {
  const spot = root.querySelector<HTMLElement>(".bg-spot");
  const dots = spot?.querySelector<HTMLElement>(".bg-spot-dots");
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (!spot || !dots || !fine.matches || reduce.matches) return () => {};
  let x = 0;
  let y = 0;
  let raf = 0;
  const paint = () => {
    raf = 0;
    spot.style.transform = `translate3d(${x - R}px, ${y - R}px, 0)`;
    dots.style.transform = `translate3d(${R - x}px, ${R - y}px, 0)`;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    x = Math.round(e.clientX);
    y = Math.round(e.clientY);
    spot.classList.add("is-on");
    if (!raf) raf = requestAnimationFrame(paint);
  };
  const out = (e: MouseEvent) => {
    if (!e.relatedTarget) spot.classList.remove("is-on");
  };
  addEventListener("pointermove", move, { passive: true });
  root.addEventListener("mouseout", out);
  const stop = () => {
    removeEventListener("pointermove", move);
    root.removeEventListener("mouseout", out);
    reduce.removeEventListener("change", onReduce);
    if (raf) cancelAnimationFrame(raf);
    spot.classList.remove("is-on");
    spot.style.transform = dots.style.transform = "";
  };
  const onReduce = () => reduce.matches && stop();
  reduce.addEventListener("change", onReduce);
  return stop;
}
