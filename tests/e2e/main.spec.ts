// The main path, in every browser engine, with motion on: load, scroll, every tab, and the first thing to do in every demo.
import type { Locator, Page } from "@playwright/test";
import { PROJECTS, arrive, expect, open, overflow, tab, test, walk } from "./site.ts";

const FIRST: Record<(typeof PROJECTS)[number], (d: Locator, page: Page) => Promise<void>> = {
  fin: async (d) => {
    await d.locator("[data-a=clear]").click();
    await expect(d.locator("[data-n=c]")).toHaveText("0");
  },
  try: async (d) => {
    await d.locator("[data-g=history]").click();
    await expect(d.locator("[data-g=history]")).toHaveAttribute("aria-checked", "true");
  },
  rbi: async (d) => {
    await d.locator("[data-q='2']").click();
    await expect(d.locator("[data-q='2']")).toHaveAttribute("aria-pressed", "true");
  },
  lum: async (d) => {
    const front = d.locator(".l-f").first();
    const back = d.locator(".l-b").first();
    await expect(front).toBeVisible();
    await expect(back).toBeHidden(); // some engines draw the answer, mirrored, through the question
    await d.getByRole("button", { name: "Show the answer" }).click();
    await expect(back).toBeVisible();
    await expect(front).toBeHidden();
    await d.getByRole("button", { name: /Good/ }).click();
    await expect(d.locator(".l-f").first()).toBeVisible();
    await expect(d.locator(".l-b").first()).toBeHidden();
  },
  cha: async (d, page) => {
    await d.getByPlaceholder("Type a question").fill("total orders in march");
    await page.keyboard.press("Enter");
    await expect(d).toContainText(/Total orders in March is/i);
  },
};

for (const width of [390, 1440])
  test(`the page works from top to bottom at ${width}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    await walk(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const id of ["fin", "lum"]) {
      await arrive(page, id);
      const video = page.locator(`#p-${id} video`);
      await video.scrollIntoViewIfNeeded();
      const still = page.locator(`#p-${id} .win img`);
      const [a, b] = [(await video.boundingBox())!, (await still.boundingBox())!];
      for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(a[k] - b[k]), `${id} ${k}`).toBeLessThanOrEqual(1);
    }
    for (const id of PROJECTS) {
      for (const n of [1, 2]) await tab(page, id, n);
      const demo = page.locator(`#v-${id}-2 .d-${id}`);
      await FIRST[id](demo, page);
      expect(await overflow(page), id).toBeLessThanOrEqual(0);
    }
    await page.locator("#skills").scrollIntoViewIfNeeded();
    await page.locator('.wd[data-area="1"]').filter({ hasText: "Transformers" }).click();
    await page.locator("[data-b=day]").click();
    await expect(page.locator("[data-b=day]")).toHaveAttribute("aria-pressed", "true");
  });
