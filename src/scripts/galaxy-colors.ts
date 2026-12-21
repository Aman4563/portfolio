// Point colours for the galaxy, read from the design tokens so both themes stay in step.
// Topic colours are hsl(<hue> var(--topic-sl)); --topic-sl is set per theme in src/styles/galaxy.css.
import type { GalaxySource } from "../lib/schema.ts";

export type ColorMode = "source" | "topic";
export type RGB = [number, number, number];

/** What the renderers need to colour a point. */
export interface ColorItem {
  source: GalaxySource;
  hue: number;
}

/** Source order for legends and the list view (kept here so no client code imports zod). */
export const SOURCES: GalaxySource[] = ["lumen", "finresearch", "project"];

export const SOURCE_LABEL: Record<GalaxySource, string> = {
  lumen: "Lumen lectures",
  finresearch: "finresearch",
  project: "Projects",
};
const SOURCE_TOKEN: Record<GalaxySource, string> = { lumen: "--blue", finresearch: "--pass", project: "--fail" };

/** Topic hues spread evenly around the wheel, in topic order. */
export const topicHue = (index: number, count: number) => Math.round((index * 360) / count);

export const colorCss = (i: ColorItem, mode: ColorMode) =>
  mode === "source" ? `var(${SOURCE_TOKEN[i.source]})` : `hsl(${i.hue} var(--topic-sl))`;

/**
 * Flat RGB array (3 floats per item) for the renderers. `probe` sits inside the galaxy so it inherits the theme's
 * tokens; the browser resolves each colour, so any CSS colour syntax works.
 */
export function rgbFor(probe: HTMLElement, items: ColorItem[], mode: ColorMode): Float32Array {
  const cache = new Map<string, RGB>();
  const out = new Float32Array(items.length * 3);
  items.forEach((it, k) => {
    const css = colorCss(it, mode);
    if (!cache.has(css)) {
      probe.style.color = css;
      const m = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ["0", "0", "0"];
      cache.set(css, [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255]);
    }
    out.set(cache.get(css)!, k * 3);
  });
  return out;
}
