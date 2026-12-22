// Hero field wiring, framework-free and small: the "Browse all as a list" toggle and the server-rendered list are
// wired at once; the field itself (src/visual/field.ts, raw WebGL with a 2D fallback) is fetched only at idle after
// load, so none of its code competes with first paint. three.js is never involved.
import type { GalaxySource } from "../lib/schema.ts";
import type { FieldHandle, FieldItem } from "../visual/field.ts";

/** Runs `fn` once the page has loaded and the main thread is idle (timeout fallback where idle callbacks are missing). */
function afterLoadIdle(fn: () => void) {
  const go = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 300); // Safari before 18 has no requestIdleCallback
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

export function initGalaxy(root: HTMLElement) {
  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const toggle = q<HTMLButtonElement>("[data-galaxy-toggle]");
  const list = q<HTMLElement>("[data-galaxy-list]");
  // The list rows carry everything the field needs, in the same order as the embedded points.
  const items: FieldItem[] = [...list.querySelectorAll<HTMLLIElement>("li[data-source]")].map((li) => {
    const a = li.querySelector("a")!;
    return { title: a.textContent ?? "", url: a.href, source: li.dataset.source as GalaxySource, topic: li.dataset.topic ?? "" };
  });
  let field: FieldHandle | null = null;
  const isOpen = () => toggle.getAttribute("aria-expanded") === "true";
  const setOpen = (open: boolean) => {
    toggle.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
    root.toggleAttribute("data-galaxy-open", open);
    field?.setPaused(open);
  };
  toggle.addEventListener("click", () => setOpen(!isOpen()));
  // Escape from anywhere in the list closes it and returns to the toggle.
  list.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });

  afterLoadIdle(() => {
    const points = JSON.parse(q<HTMLScriptElement>("[data-galaxy-points]").textContent ?? "[]") as number[][];
    const flat = JSON.parse(q<HTMLScriptElement>("[data-galaxy-links]").textContent ?? "[]") as number[];
    if (points.length !== items.length || items.length === 0) {
      root.dataset.galaxyMode = "none"; // no data, no field (the motion loader waits for this or for ready)
      return;
    }
    const edges: [number, number][] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) edges.push([flat[i], flat[i + 1]]);
    import("../visual/field.ts")
      .then(({ startField }) => {
        field = startField(root, items, Float32Array.from(points.flat()), edges);
        field.setPaused(isOpen());
      })
      .catch(() => {
        root.dataset.galaxyMode = "none";
      });
  });
  // Last synchronous step: the toggle shows only now (galaxy.css), and the inline script's load check passes.
  root.dataset.galaxyWired = "";
}
