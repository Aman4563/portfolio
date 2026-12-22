// `flat` is the finished, still page: for visitors who prefer reduced motion, and for pictures (?still).
export const query = new URLSearchParams(location.search);
export const still = query.has("still");
export const flat = still || matchMedia("(prefers-reduced-motion: reduce)").matches;
export const byId = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
export const one = <T extends Element = HTMLElement>(root: ParentNode, q: string): T => root.querySelector<T>(q)!;
export const all = <T extends Element = HTMLElement>(root: ParentNode, q: string): T[] => [...root.querySelectorAll<T>(q)];
/** Phones and small tablets: cards stop stacking and the figures sit in the text. */
export const narrow = () => innerWidth <= 860;
/** Runs f when the width changes. Phones fire resize when the address bar moves; that is not a new width. */
export function onWidth(f: () => void) {
  let w = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === w) return;
    w = innerWidth;
    f();
  });
}
/** Sizes a canvas to its box at the screen's density (2 at most) and returns that box. */
export function fit(c: HTMLCanvasElement, g: CanvasRenderingContext2D, w = c.clientWidth, h = c.clientHeight): [number, number] {
  const d = Math.min(2, devicePixelRatio || 1);
  c.width = w * d;
  c.height = h * d;
  g.setTransform(d, 0, 0, d, 0, 0);
  return [w, h];
}
