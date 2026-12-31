import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { PROJECTS, expect, open, tab, test, walk } from "./site.ts";

const violations = async (page: Page, part = "html") => {
  const r = await new AxeBuilder({ page }).include(part).analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`);
};

for (const width of [390, 1440]) {
  for (const n of [0, 1, 2])
    test(`axe finds nothing with tab ${n + 1} of every project open, at ${width}`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await walk(page);
      expect(await violations(page)).toEqual([]);
      for (const id of PROJECTS) {
        await tab(page, id, n);
        expect(await violations(page, "#projects"), id).toEqual([]);
      }
    });

  test(`everything to press is at least 44 px high, at ${width}`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500, isMobile: width < 500 });
    const page = await context.newPage();
    await page.route(/githubusercontent|api\.github/, (r) => r.abort());
    await open(page);
    await walk(page);
    for (const [id, n] of PROJECTS.flatMap((id) => [0, 1, 2].map((n) => [id, n] as const))) {
      await tab(page, id, n);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("button,a,select,input:not([type=range]),[role=button]")]
          .filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest(".skip,.vh"))
          .flatMap((e) => {
            const around = ["::before", "::after"].map((part) => getComputedStyle(e, part)).filter((s) => s.content !== "none" && s.position === "absolute");
            const h = Math.max(e.getBoundingClientRect().height, ...around.map((s) => parseFloat(s.height) || 0));
            return h && h < 43.5 ? [`${e.tagName}.${e.className} "${(e.textContent ?? "").trim().slice(0, 24)}" ${h.toFixed(1)}`] : [];
          }),
      );
      expect(small, `${id}, tab ${n + 1}`).toEqual([]);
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

test("the keyboard's place is always visible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await tab(page, "fin", 2);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.evaluate(() => scrollTo(0, 0));
  const seen = new Set<string>();
  const bare: string[] = [];
  for (let i = 0; i < 160; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const ring = (s: CSSStyleDeclaration) => s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2;
      return { name: `${e.tagName}.${e.className?.toString()} ${(e.textContent ?? "").trim().slice(0, 30)}`, ok: e === document.body || ring(getComputedStyle(e)) || ring(getComputedStyle(e, "::after")) };
    });
    seen.add(at.name);
    if (!at.ok) bare.push(at.name);
  }
  expect(seen.size).toBeGreaterThan(80);
  expect(bare).toEqual([]);
});

for (const [width, height] of [[1440, 900], [390, 844]])
  for (const key of ["Tab", "Shift+Tab"])
    test(`the menu never covers what the keyboard is on: ${key} at ${width}`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height });
      await open(page, ""); // the still page has no fixed menu
      await walk(page);
      const covered: string[] = [];
      let stops = 0;
      for (; stops < 260; stops++) {
        await page.keyboard.press(key);
        await page.waitForTimeout(30);
        const at = await page.evaluate(() => {
          const e = document.activeElement as HTMLElement;
          const menu = document.querySelector("header")!;
          if (e === document.body) return "end";
          if (menu.contains(e) || e.matches(".skip")) return "";
          const { top } = e.getBoundingClientRect();
          const by = menu.getBoundingClientRect().bottom - top;
          return by > 0 ? `${e.tagName} "${(e.textContent ?? "").trim().slice(0, 30)}" by ${Math.round(by)} px` : "";
        });
        if (at === "end" && stops > 0) break;
        if (at) covered.push(at);
      }
      expect(stops).toBeGreaterThan(60);
      expect(covered).toEqual([]);
    });
