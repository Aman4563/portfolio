import { describe, expect, it } from "vitest";
import { contrast, fieldPalette, luminance, mix, over, parseColor, PHONE_FIELD, phonePalette } from "../../src/visual/color";

const DARK = { blue: "#7dd3fc", pass: "#86efac", fail: "#fbbf24", bg: "#0a0b0d" };
const LIGHT = { blue: "#0369a1", pass: "#137036", fail: "#a64b08", bg: "#f7f8fa" };
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 3));
/** HSL hue in degrees. */
const hue = ([r, g, b]: number[]) => {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

describe("parseColor", () => {
  it("reads hex and the rgb() forms getComputedStyle returns", () => {
    close(parseColor("#7dd3fc"), [125 / 255, 211 / 255, 252 / 255]);
    close(parseColor("#fff"), [1, 1, 1]);
    close(parseColor("rgb(125, 211, 252)"), [125 / 255, 211 / 255, 252 / 255]);
    close(parseColor("rgb(125 211 252)"), [125 / 255, 211 / 255, 252 / 255]);
    close(parseColor("rgba(10, 11, 13, 0.5)"), [10 / 255, 11 / 255, 13 / 255]);
  });

  it("falls back to black for anything it cannot read", () => {
    expect(parseColor("not a colour")).toEqual([0, 0, 0]);
  });
});

describe("mixing and compositing", () => {
  it("mix interpolates per channel", () => {
    close(mix([0, 0, 0], [1, 0.5, 0.2], 0), [0, 0, 0]);
    close(mix([0, 0, 0], [1, 0.5, 0.2], 1), [1, 0.5, 0.2]);
    close(mix([0, 0, 0], [1, 0.5, 0.2], 0.5), [0.5, 0.25, 0.1]);
  });

  it("over composites a colour at an alpha onto a background", () => {
    close(over([1, 1, 1], [0, 0, 0], 0.25), [0.75, 0.75, 0.75]);
    close(over([0.2, 0.2, 0.2], [1, 0, 0], 0), [0.2, 0.2, 0.2]);
  });

  it("contrast follows WCAG", () => {
    expect(contrast([0, 0, 0], [1, 1, 1])).toBeCloseTo(21, 5);
    expect(contrast([1, 1, 1], [1, 1, 1])).toBeCloseTo(1, 5);
    expect(luminance([1, 1, 1])).toBeCloseTo(1, 5);
    // The tokens the field draws with are AA on their own page colour.
    for (const t of [DARK, LIGHT]) for (const c of [t.blue, t.pass, t.fail]) expect(contrast(parseColor(c), parseColor(t.bg))).toBeGreaterThan(4.5);
  });
});

describe("fieldPalette", () => {
  it("glows additively on the dark page and draws ink over the light one", () => {
    expect(fieldPalette(DARK, "dark").blend).toBe("add");
    expect(fieldPalette(LIGHT, "light").blend).toBe("over");
  });

  it("colours each source from its own token, so a theme change recolours the field", () => {
    for (const [tokens, theme] of [
      [DARK, "dark"],
      [LIGHT, "light"],
    ] as const) {
      const p = fieldPalette(tokens, theme);
      const src = { lumen: tokens.blue, finresearch: tokens.pass, project: tokens.fail };
      for (const s of ["lumen", "finresearch", "project"] as const) {
        const token = parseColor(src[s]);
        // The halo is the token's own hue, the core is a brighter (dark) or the same ink (light).
        expect(Math.abs(hue(p.source[s].halo) - hue(token))).toBeLessThan(1);
        if (theme === "dark") expect(luminance(p.source[s].core)).toBeGreaterThan(luminance(token));
        else close(p.source[s].core, token);
      }
    }
  });

  it("keeps the links fainter than the points", () => {
    for (const p of [fieldPalette(DARK, "dark"), fieldPalette(LIGHT, "light")]) {
      expect(p.linkAlpha).toBeGreaterThan(0);
      expect(p.linkAlpha).toBeLessThan(p.haloAlpha);
    }
  });
});

describe("phonePalette", () => {
  it("draws over the page in each source's own colour: no whitened cores, no flashes", () => {
    for (const [tokens, theme] of [
      [DARK, "dark"],
      [LIGHT, "light"],
    ] as const) {
      const p = phonePalette(fieldPalette(tokens, theme));
      expect(p.blend).toBe("over");
      expect(p.hotMix).toBe(0);
      const src = { lumen: tokens.blue, finresearch: tokens.pass, project: tokens.fail };
      for (const s of ["lumen", "finresearch", "project"] as const) {
        close(p.source[s].core, parseColor(src[s]));
        close(p.source[s].halo, parseColor(src[s]));
      }
    }
  });

  it("draws halos, bloom and links stronger than the desktop field (the stage opacity bounds the result)", () => {
    for (const [tokens, theme] of [
      [DARK, "dark"],
      [LIGHT, "light"],
    ] as const) {
      const base = fieldPalette(tokens, theme);
      const p = phonePalette(base);
      expect(p.haloAlpha).toBeGreaterThan(base.haloAlpha);
      expect(p.bloomAlpha).toBeGreaterThan(base.bloomAlpha);
      expect(p.linkAlpha).toBeGreaterThan(base.linkAlpha);
      for (const a of [p.coreAlpha, p.haloAlpha, p.bloomAlpha, p.linkAlpha]) expect(a).toBeLessThanOrEqual(1);
    }
  });
});

describe("PHONE_FIELD", () => {
  // The page under the 390 px headline with the field hidden (glows and grain on): its brightest pixel on the dark
  // theme, its darkest on the light one, measured from screenshots and rounded outwards.
  const PAGE = { dark: parseColor("rgb(24, 28, 30)"), light: parseColor("rgb(234, 238, 240)") };
  const TEXT = { dark: { headline: "#eceef1", em: DARK.blue }, light: { headline: "#0f1318", em: LIGHT.blue } };
  const TOKENS = { dark: DARK, light: LIGHT };
  // 4.5:1 plus a margin for the grain on top.
  const MIN = 4.8;

  for (const theme of ["dark", "light"] as const) {
    const { opacity, wordKeep } = PHONE_FIELD[theme];
    const tokens = [TOKENS[theme].blue, TOKENS[theme].pass, TOKENS[theme].fail].map(parseColor);

    it(`keeps the ${theme} headline at ${MIN}:1 over a pile of points in any source colour`, () => {
      const text = parseColor(TEXT[theme].headline);
      for (const t of tokens) expect(contrast(text, over(PAGE[theme], t, opacity))).toBeGreaterThanOrEqual(MIN);
    });

    it(`keeps the ${theme} emphasised words at ${MIN}:1, the field mostly cleared behind them`, () => {
      const em = parseColor(TEXT[theme].em);
      for (const t of tokens) expect(contrast(em, over(PAGE[theme], t, opacity * wordKeep))).toBeGreaterThanOrEqual(MIN);
    });

    it(`is still clearly there on the ${theme} theme`, () => {
      expect(contrast(PAGE[theme], over(PAGE[theme], tokens[0], opacity))).toBeGreaterThan(2);
    });
  }
});
