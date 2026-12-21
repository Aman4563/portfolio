// Point colours for the galaxy, read from the design tokens so both themes stay in step.
import type { GalaxyItem, GalaxySource } from "../lib/schema.ts";

export type ColorMode = "source" | "topic";
export type RGB = [number, number, number];

/** Source order for legends and the list view (kept here so the island never imports zod at runtime). */
export const SOURCES: GalaxySource[] = ["lumen", "finresearch", "project"];

export const SOURCE_LABEL: Record<GalaxySource, string> = {
  lumen: "Lumen lectures",
  finresearch: "finresearch",
  project: "Projects",
};
const SOURCE_TOKEN: Record<GalaxySource, string> = { lumen: "--blue", finresearch: "--pass", project: "--fail" };

const isLight = () => document.documentElement.getAttribute("data-theme") === "light";

/** Resolves a CSS colour (token or hsl) to 0..1 sRGB through the browser, so any colour syntax works. */
function resolve(probe: HTMLElement, css: string): RGB {
  probe.style.color = css;
  const m = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ["0", "0", "0"];
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
}

/** Topics in first-appearance order (Lumen parts in curriculum order, then finresearch, then projects). */
export const topicsOf = (items: GalaxyItem[]) => [...new Set(items.map((i) => i.topic))];

/** One CSS colour per source and per topic; topic hues are spread evenly around the wheel. */
export function palette(probe: HTMLElement, items: GalaxyItem[]) {
  const light = isLight();
  const source = Object.fromEntries(
    (Object.keys(SOURCE_TOKEN) as GalaxySource[]).map((s) => [s, `var(${SOURCE_TOKEN[s]})`]),
  ) as Record<GalaxySource, string>;
  const topics = topicsOf(items);
  const topic = new Map(
    topics.map((t, i) => [t, `hsl(${Math.round((i * 360) / topics.length)} ${light ? "70% 36%" : "78% 68%"})`]),
  );
  const css = (i: GalaxyItem, mode: ColorMode) => (mode === "source" ? source[i.source] : topic.get(i.topic)!);
  /** Flat RGB array (3 floats per item) for the renderers. */
  const rgb = (mode: ColorMode) => {
    const cache = new Map<string, RGB>();
    const out = new Float32Array(items.length * 3);
    items.forEach((it, k) => {
      const c = css(it, mode);
      if (!cache.has(c)) cache.set(c, resolve(probe, c));
      out.set(cache.get(c)!, k * 3);
    });
    return out;
  };
  return { css, rgb, topics, sourceCss: (s: GalaxySource) => source[s], topicCss: (t: string) => topic.get(t)! };
}
