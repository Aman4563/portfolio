// Colour for the hero field, from the design tokens: parsing, mixing, WCAG contrast, and the per-theme palette.
import type { GalaxySource } from "../lib/schema.ts";

export type RGB = [number, number, number];

/** Reads "#rgb", "#rrggbb" and the rgb()/rgba() forms getComputedStyle returns, as 0..1 channels. Black otherwise. */
export function parseColor(css: string): RGB {
  const s = css.trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  return m ? [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255] : [0, 0, 0];
}

export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** `fg` at `alpha` composited over an opaque `bg`. */
export const over = (bg: RGB, fg: RGB, alpha: number): RGB => mix(bg, fg, alpha);

/** WCAG relative luminance. */
export function luminance(c: RGB): number {
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export type Theme = "dark" | "light";
export interface Tokens {
  blue: string;
  pass: string;
  fail: string;
  bg: string;
}

export interface Palette {
  /** "add": light adds to the dark page (glow). "over": ink drawn over the light page. */
  blend: "add" | "over";
  source: Record<GalaxySource, { core: RGB; halo: RGB }>;
  /** Peak opacities of a point's core and halo, a link, and a pulse head. */
  coreAlpha: number;
  haloAlpha: number;
  /** The wide, faint gaussian under each halo. */
  bloomAlpha: number;
  linkAlpha: number;
  pulseAlpha: number;
  /** Pulse heads: this much of the way from the source colour to `hot`. */
  hot: RGB;
  hotMix: number;
}

const WHITE: RGB = [1, 1, 1];

/**
 * Dark: each source glows in its own token, with a core lifted toward white. Light: additive light vanishes on a
 * near-white page, so the core is the token itself (an AA ink on the page) and the halo a softer wash of it.
 */
export function fieldPalette(t: Tokens, theme: Theme): Palette {
  const tok = { lumen: parseColor(t.blue), finresearch: parseColor(t.pass), project: parseColor(t.fail) };
  const each = (f: (c: RGB) => { core: RGB; halo: RGB }) =>
    ({ lumen: f(tok.lumen), finresearch: f(tok.finresearch), project: f(tok.project) }) as Palette["source"];
  if (theme === "dark")
    return {
      blend: "add",
      // Halos light enough that the dense clusters, where many add up, keep their hue instead of burning to white.
      source: each((c) => ({ core: mix(c, WHITE, 0.38), halo: c })),
      coreAlpha: 0.95,
      haloAlpha: 0.24,
      bloomAlpha: 0.045,
      linkAlpha: 0.2,
      pulseAlpha: 1,
      hot: WHITE,
      hotMix: 0.6,
    };
  return {
    blend: "over",
    // Ink cores with a pale wash of their own hue: a soft bleed on paper, not a blot.
    source: each((c) => ({ core: c, halo: mix(c, WHITE, 0.3) })),
    coreAlpha: 0.9,
    haloAlpha: 0.12,
    bloomAlpha: 0.025,
    linkAlpha: 0.11,
    pulseAlpha: 0.95,
    hot: parseColor(t.blue),
    hotMix: 0.35,
  };
}

/**
 * The palette for phones, where the field sits under the headline. Both themes draw "over" with each source's own
 * colour, no whitened cores and no flashes, so wherever sprites pile up the strongest pixel is one of the tokens: the
 * worst case for the text is then `over(page, token, opacity)`, whatever the overlap, the alphas or the moment.
 */
export function phonePalette(p: Palette): Palette {
  const flat = (c: { core: RGB; halo: RGB }) => ({ core: c.core, halo: c.core });
  const tok = (c: { core: RGB; halo: RGB }) => (p.blend === "add" ? { core: c.halo, halo: c.halo } : flat(c));
  // The stage's opacity caps the strongest pixel, so the sprites themselves can be fuller: wider halos and clearer
  // links make the sparse slice read as a constellation rather than a scatter of dim specks.
  const dark = p.blend === "add";
  return {
    ...p,
    blend: "over",
    source: { lumen: tok(p.source.lumen), finresearch: tok(p.source.finresearch), project: tok(p.source.project) },
    haloAlpha: dark ? 0.55 : 0.4,
    bloomAlpha: dark ? 0.12 : 0.08,
    linkAlpha: dark ? 0.5 : 0.42,
    hotMix: 0,
  };
}

/**
 * Phones: the stage's opacity behind the headline, and the share of it left behind the emphasised words (whose colour
 * is the field's own blue). Checked against the measured page under the headline in tests/unit/field-color.test.ts.
 */
export const PHONE_FIELD: Record<Theme, { opacity: number; wordKeep: number }> = {
  dark: { opacity: 0.38, wordKeep: 0.6 },
  light: { opacity: 0.6, wordKeep: 0.06 },
};
