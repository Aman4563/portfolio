// Cursor spotlight on [data-spotlight] tiles: the tile's ::before is a soft blob moved with transform through --mx/--my
// (pointer position inside the tile), eased toward the pointer on the shared loop.
import { add, follow } from "./loop.ts";
import { finePointer } from "./pointer.ts";

const TAU = 60; // ms

function track(tile: HTMLElement): () => void {
  let rect: DOMRect | null = null;
  let x = 0, y = 0, tx = 0, ty = 0;
  let running = false;
  let last = 0;
  const set = () => {
    tile.style.setProperty("--mx", `${Math.round(x * 10) / 10}px`);
    tile.style.setProperty("--my", `${Math.round(y * 10) / 10}px`);
  };
  const step = (now: number) => {
    const k = last ? follow(now - last, TAU) : 0.3;
    last = now;
    x += (tx - x) * k;
    y += (ty - y) * k;
    const done = Math.abs(tx - x) < 0.5 && Math.abs(ty - y) < 0.5;
    if (done) [x, y] = [tx, ty];
    set();
    running = !done;
    return running;
  };
  const target = (e: PointerEvent) => {
    rect ??= tile.getBoundingClientRect();
    tx = Math.round(e.clientX - rect.left);
    ty = Math.round(e.clientY - rect.top);
  };
  const forget = () => (rect = null); // the tile moved under a still pointer (scroll, resize)
  const enter = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    rect = null;
    target(e);
    [x, y] = [tx, ty]; // appear under the pointer, then follow
    set();
    tile.classList.add("is-lit");
    addEventListener("scroll", forget, { passive: true });
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch" || !tile.classList.contains("is-lit")) return;
    target(e);
    if (!running) {
      running = true;
      last = 0;
      add(step);
    }
  };
  const leave = () => {
    tile.classList.remove("is-lit");
    removeEventListener("scroll", forget);
  };
  tile.addEventListener("pointerenter", enter);
  tile.addEventListener("pointermove", move);
  tile.addEventListener("pointerleave", leave);
  return () => {
    leave();
    tile.removeEventListener("pointerenter", enter);
    tile.removeEventListener("pointermove", move);
    tile.removeEventListener("pointerleave", leave);
    tile.style.removeProperty("--mx");
    tile.style.removeProperty("--my");
  };
}

export function init(root: Document): () => void {
  if (!finePointer()) return () => {};
  const offs = [...root.querySelectorAll<HTMLElement>("[data-spotlight]")].map(track);
  return () => offs.forEach((f) => f());
}
