import { gapNow, gurugramTime } from "../lib/time.ts";

/**
 * Updates the [data-clock] and [data-clock-gap] elements under root every 30 s. Each element has one timer: elements an
 * earlier call already drives are left to it. Returns cleanup.
 */
export function initClocks(root: ParentNode): () => void {
  const claim = (sel: string) => {
    const els = [...root.querySelectorAll<HTMLElement>(sel)].filter((el) => !("clockBound" in el.dataset));
    for (const el of els) el.dataset.clockBound = "";
    return els;
  };
  const clocks = claim("[data-clock]");
  const gaps = claim("[data-clock-gap]");
  if (clocks.length + gaps.length === 0) return () => {};
  const tick = () => {
    const now = new Date();
    const time = gurugramTime(now);
    const gap = gapNow(now);
    for (const el of clocks) el.textContent = time;
    for (const el of gaps) el.textContent = gap;
  };
  tick();
  const id = window.setInterval(tick, 30_000);
  return () => window.clearInterval(id);
}
