import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

type Theme = "dark" | "light";

/** Opens the page in a theme, settled: reduced motion (no start states or overlays), every island hydrated. */
async function openSettled(page: Page, theme: Theme) {
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("[data-galaxy]")).toHaveAttribute("data-galaxy-wired", "");
  // client:visible islands hydrate as they scroll into view.
  for (const island of await page.locator("astro-island").all()) await island.scrollIntoViewIfNeeded();
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/**
 * Contrast of each element's text against the background it actually sits on: every ancestor's background colour,
 * translucent tints included, composited by a canvas over the opaque page colour. Decorative background images
 * (the dot grid, the glow) are left out.
 */
function contrastOf(page: Page, selector: string, mode: "text" | "fill") {
  return page.evaluate(
    ({ selector, mode }) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const paint = (color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
      };
      const read = () => Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
      const lum = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a: number[], b: number[]) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      return Array.from(document.querySelectorAll<HTMLElement>(selector))
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => {
          const chain: Element[] = [];
          for (let e: Element | null = mode === "text" ? el : el.parentElement; e; e = e.parentElement) chain.unshift(e);
          paint(getComputedStyle(document.documentElement).backgroundColor);
          for (const e of chain) paint(getComputedStyle(e).backgroundColor);
          const bg = read();
          paint(getComputedStyle(el)[mode === "text" ? "color" : "backgroundColor"]);
          const fg = read();
          const style = getComputedStyle(el);
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          return { what: `${el.className || el.tagName}: ${(el.textContent ?? "").trim().slice(0, 30)}`, ratio: ratio(fg, bg), large };
        });
    },
    { selector, mode },
  );
}

test("the contrast helper composites translucent color-mix tints", async ({ page }) => {
  await page.goto("/");
  // A chip-like probe on a known dark ground: #86efac text on its own 8% tint over #0a0b0d composites to about
  // rgb(20, 29, 26), which is 12.3:1 by hand.
  await page.evaluate(() => {
    const ground = document.createElement("div");
    ground.style.background = "#0a0b0d";
    ground.innerHTML = '<span id="contrast-probe" style="color:#86efac;background:color-mix(in srgb, #86efac 8%, transparent)">probe</span>';
    document.body.append(ground);
  });
  const [probe] = await contrastOf(page, "#contrast-probe", "text");
  expect(probe.ratio).toBeCloseTo(12.3, 1);
});

for (const theme of ["dark", "light"] as const) {
  test.describe(`${theme} theme`, () => {
    test("axe finds no violations", async ({ page }) => {
      await openSettled(page, theme);
      const result = await new AxeBuilder({ page }).analyze();
      const report = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 6).join(" | ")}`);
      expect(report).toEqual([]);
    });

    test("axe finds no violations at 390 px (the phone graph and its readout)", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openSettled(page, theme);
      await expect(page.locator(".hero .rg-svg.rg-mobile")).toBeVisible();
      const result = await new AxeBuilder({ page }).analyze();
      const report = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 6).join(" | ")}`);
      expect(report).toEqual([]);
    });

    test("text axe cannot decide (on tints and layered backgrounds) still meets 4.5:1", async ({ page }) => {
      await openSettled(page, theme);
      const result = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      const undecided = result.incomplete.flatMap((v) => v.nodes.map((n) => n.target.join(" ")));
      // Status chips are text on an 8-9% tint of their own colour; they are checked whatever axe decided.
      const selectors = [".chip", ...undecided.filter((s) => !s.includes("::"))];
      const low: string[] = [];
      for (const s of selectors) {
        for (const r of await contrastOf(page, s, "text")) if (r.ratio < (r.large ? 3 : 4.5)) low.push(`${s} → ${r.what} ${r.ratio.toFixed(2)}`);
      }
      expect(low).toEqual([]);
    });

    test("the rail's step numbers meet 4.5:1 where they show (1440 px and up)", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openSettled(page, theme);
      const nums = await contrastOf(page, "nav.rail .rail-num", "text");
      expect(nums.length).toBeGreaterThan(0);
      expect(nums.filter((r) => r.ratio < 4.5).map((r) => `${r.what} ${r.ratio.toFixed(2)}`)).toEqual([]);
    });

    test("language colours meet 3:1 against the page (non-text contrast)", async ({ page }) => {
      await openSettled(page, theme);
      const swatches = await contrastOf(page, "#activity .lang-legend .sw, #activity .lang-bar .seg", "fill");
      expect(swatches.length).toBeGreaterThan(0);
      const low = swatches.filter((r) => r.ratio < 3).map((r) => `${r.what} ${r.ratio.toFixed(2)}`);
      expect(low).toEqual([]);
    });
  });
}

test("a skip link is the first Tab stop and moves focus to #main", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.locator(":focus");
  await expect(skip).toHaveAttribute("href", "#main");
  await expect(skip).toHaveText(/skip to content/i);
  await expect(skip).toBeInViewport();
  const box = await skip.boundingBox();
  expect(box!.width).toBeGreaterThan(40);
  expect(box!.height).toBeGreaterThan(16);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("#main")).toBeFocused();
});

test("Tab reaches the nav, hero buttons, every run graph node, every tile button, the galaxy list toggle, the summary button and the footer links", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-galaxy]")).toHaveAttribute("data-galaxy-wired", "");
  // Label every stop the test needs, in the order a keyboard user should meet them.
  const expected = await page.evaluate(() => {
    const groups: [string, string][] = [
      ["skip", "a.skip-link"],
      ["nav", "header nav a"],
      ["summary", "#summary-open"],
      ["hero", ".hero .ctas a"],
      // The graph's nodes are real links, right after the buttons (the desktop layout at this width).
      ["graph", ".hero .rg-desktop .rg-node"],
      ["tile", "#runs .tile .tile-actions a"],
      // The galaxy moved below Runs (the Knowledge map block), so its toggle now comes after the tiles.
      ["galaxy-toggle", "[data-galaxy-toggle]"],
      ["footer", "footer a"],
    ];
    const keys: string[] = [];
    for (const [group, sel] of groups) {
      document.querySelectorAll(sel).forEach((el, i) => {
        el.setAttribute("data-tab-key", `${group}:${i}`);
        keys.push(`${group}:${i}`);
      });
    }
    return keys;
  });
  expect(expected.filter((k) => k.startsWith("tile:")).length).toBe(6);
  expect(expected.filter((k) => k.startsWith("graph:")).length).toBe(8); // owner, 4 repos, 3 upstream projects
  expect(expected.filter((k) => k.startsWith("footer:")).length).toBeGreaterThan(0);

  const seen: string[] = [];
  for (let i = 0; i < 400 && seen.length < expected.length; i++) {
    await page.keyboard.press("Tab");
    const key = await page.evaluate(() => document.activeElement?.getAttribute("data-tab-key") ?? null);
    if (key && !seen.includes(key)) seen.push(key);
  }
  expect(seen).toEqual(expected);
});

test.describe("repository filter tabs", () => {
  test("are hidden without JavaScript, where they would do nothing", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.locator("#runs tbody tr")).toHaveCount(4);
    await expect(page.locator("#runs tbody tr:visible")).toHaveCount(4);
    await expect(page.locator("#runs [role=tablist]")).toBeHidden();
    await expect(page.locator("#runs [role=tab]:visible")).toHaveCount(0);
    await ctx.close();
  });

  test("stay hidden until the island has hydrated, then work", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("load");
    // client:visible: the island is still server HTML while it is below the fold.
    await expect(page.locator("#runs astro-island[ssr]")).toHaveCount(1);
    await expect(page.locator("#runs .repo-tabs")).toBeHidden();
    await page.locator("#runs .repo-index").scrollIntoViewIfNeeded();
    await expect(page.locator("#runs astro-island[ssr]")).toHaveCount(0);
    await expect(page.locator("#runs .repo-tabs")).toBeVisible();
    await page.locator("#runs").getByRole("tab", { name: "Live", exact: true }).click();
    await expect(page.locator("#runs tbody tr:not([hidden])")).toHaveCount(2);
  });
});
