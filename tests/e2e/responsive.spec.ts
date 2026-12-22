import { test, expect, type Page } from "@playwright/test";

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

// The motion layer starts after the galaxy's first seconds; scanning once it runs covers its start states too.
const motionReady = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-motion", "on", { timeout: 20_000 });

for (const vp of VIEWPORTS) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test("no horizontal scroll at any scroll position", async ({ page }) => {
      await page.goto("/");
      await motionReady(page);
      const over: string[] = [];
      for (let y = 0; ; y += vp.height / 2) {
        const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
        const at = Math.min(y, max);
        await page.evaluate((top) => window.scrollTo(0, top), at);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        if (width > vp.width) over.push(`scrollWidth ${width} at y=${at}`);
        if (at >= max) break;
      }
      expect(over).toEqual([]);
    });

    test("a nav jump lands each section below the sticky header", async ({ page }) => {
      await page.goto("/");
      const hrefs = await page.locator("header nav a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
      expect(hrefs.length).toBe(5);
      // Up to 1000 px the links sit behind the menu button (tests/e2e/header.spec.ts), which closes after each jump.
      const menu = page.locator(".site-header .menu-btn");
      const compact = vp.width <= 1000;
      await expect(menu).toBeVisible({ visible: compact });
      const hidden: string[] = [];
      for (const href of hrefs) {
        await page.evaluate(() => window.scrollTo(0, 0));
        if (compact) await menu.click();
        await page.locator(`header nav a[href="${href}"]`).click();
        await expect(page).toHaveURL(new RegExp(`${href}$`));
        const gap = await page.evaluate((id) => {
          const header = document.querySelector(".site-header")!.getBoundingClientRect();
          return document.getElementById(id)!.getBoundingClientRect().top - header.bottom;
        }, href.slice(1));
        if (gap < -0.5) hidden.push(`${href}: ${Math.round(-gap)}px under the header`);
      }
      expect(hidden).toEqual([]);
    });
  });
}
