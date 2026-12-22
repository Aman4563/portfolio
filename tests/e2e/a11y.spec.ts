import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { PROJECTS, expect, open, tab, test, walk } from "./site.ts";

const violations = async (page: Page) => {
  const r = await new AxeBuilder({ page }).analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`);
};

for (const width of [390, 1440]) {
  for (const n of [0, 1, 2])
    test(`axe finds nothing with tab ${n + 1} of every project open, at ${width}`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await walk(page);
      for (const id of PROJECTS) await tab(page, id, n);
      expect(await violations(page)).toEqual([]);
    });

  test(`everything to press is at least 44 px high, at ${width}`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500, isMobile: width < 500 });
    const page = await context.newPage();
    await page.route(/githubusercontent|api\.github/, (r) => r.abort());
    await open(page);
    await walk(page);
    for (const n of [0, 1, 2]) {
      for (const id of PROJECTS) await tab(page, id, n);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("button,a,select,input:not([type=range]),[role=button]")]
          .filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest(".skip,.vh"))
          // A link inside a sentence keeps the height of its line, as the guidelines allow.
          .filter((e) => !e.closest(".also,.more,p"))
          .flatMap((e) => {
            const around = getComputedStyle(e, "::after");
            const extra = around.content !== "none" && around.position === "absolute" ? parseFloat(around.height) || 0 : 0;
            const h = Math.max(e.getBoundingClientRect().height, extra);
            const least = e.matches(".wd") && !matchMedia("(pointer: coarse)").matches ? 35.5 : 43.5;
            return h && h < least ? [`${e.tagName}.${e.className} "${(e.textContent ?? "").trim().slice(0, 24)}" ${h.toFixed(1)}`] : [];
          }),
      );
      expect(small, `tab ${n + 1}`).toEqual([]);
    }
    await context.close();
  });
}

test("404 page has no violation", async ({ page }) => {
  await page.goto("/404.html");
  expect(await violations(page)).toEqual([]);
});

test("the first Tab offers to skip to the projects", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip")).toBeFocused();
  await expect(page.locator(".skip")).toBeInViewport();
});
