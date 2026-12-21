import { gapNow, gurugramTime } from "../lib/time.ts";

/** Updates every [data-clock] and [data-clock-gap] under root every 30 s. Returns cleanup. */
export function initClocks(root: ParentNode): () => void {
  const tick = () => {
    const now = new Date();
    const time = gurugramTime(now);
    const gap = gapNow(now);
    root.querySelectorAll("[data-clock]").forEach((el) => (el.textContent = time));
    root.querySelectorAll("[data-clock-gap]").forEach((el) => (el.textContent = gap));
  };
  tick();
  const id = window.setInterval(tick, 30_000);
  return () => window.clearInterval(id);
}
