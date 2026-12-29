// The main path, in every browser engine, with motion on: load, scroll, every tab, and the first thing to do in every demo.
import type { Locator } from "@playwright/test";
import { PROJECTS, arrive, expect, open, overflow, tab, test, walk } from "./site.ts";

const FIRST: Record<(typeof PROJECTS)[number], (d: Locator) => Promise<void>> = {
  aud: async (d) => {
    await d.locator("[data-a=every]").click();
    await expect(d.locator("[data-a=every] .u-st")).toHaveText("1");
    await d.locator("[data-v=fooled]").click();
    await expect(d.locator(".u-end")).toContainText("Right, and the marks prove it.");
  },
  sms: async (d) => {
    await d.getByRole("button", { name: "Money out" }).click();
    for (const word of ["3352.50", "978", "SAI KRUPA VEGETABLES"]) await d.getByRole("button", { name: word, exact: true }).click();
    await expect(d.locator(".s-ask")).toContainText("You read it fully right.");
  },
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
  ans: async (d) => {
    for (const i of [0, 3, 1]) await d.locator(`.a-list [data-c="${i}"]`).click();
    await expect(d.locator(".a-do")).toContainText("on all 6 pairs");
    await d.getByRole("button", { name: "The whole test" }).click();
    await d.getByRole("button", { name: "Tuned model" }).click();
    await expect(d.locator(".a-say")).toContainText("0.454");
  },
};

for (const width of [390, 1440])
  test(`the page works from top to bottom at ${width}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    await walk(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.locator("#results .rz3 .pic").scrollIntoViewIfNeeded();
    // The page itself says when a picture has played: on a busy machine it can start late.
    for (const tile of [".rz3", ".rz4"]) await expect(page.locator(`#results ${tile}`)).not.toHaveClass(/\b(wait|play)\b/, { timeout: 30_000 });
    // Each dot rests at the end of its line.
    const stray = await page.locator("#results .mv").evaluateAll((dots) =>
      dots.filter((d) => {
        const [a, svg] = [d.getBoundingClientRect(), d.closest("svg")!.getBoundingClientRect()];
        return a.width > 0 && (a.y + a.height / 2 < svg.y + 4 || a.x < svg.x + svg.width * 0.9);
      }).length,
    );
    expect(stray, "dots off their lines").toBe(0);
    for (const id of ["fin", "lum"]) {
      await arrive(page, id);
      const video = page.locator(`#p-${id} video`);
      await video.scrollIntoViewIfNeeded();
      const still = page.locator(`#p-${id} .win img`);
      const [a, b] = [(await video.boundingBox())!, (await still.boundingBox())!];
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { message: `${id} plays`, timeout: 15_000 }).toBeGreaterThan(0);
      for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(a[k] - b[k]), `${id} ${k}`).toBeLessThanOrEqual(1);
    }
    for (const id of PROJECTS)
      await test.step(id, async () => {
        for (const n of [1, 2]) await tab(page, id, n);
        const demo = page.locator(`#v-${id}-2 .d-${id}`);
        await FIRST[id](demo);
        expect(await overflow(page), id).toBeLessThanOrEqual(0);
      });
    await page.locator("#research h2").first().scrollIntoViewIfNeeded();
    await expect(page.locator(".amb")).toBeVisible({ visible: width > 860 });
    await page.locator("#skills").scrollIntoViewIfNeeded();
    const skill = page.locator("button.skill", { hasText: "Transformers" });
    await skill.click();
    await expect(skill).toHaveAttribute("aria-expanded", "true");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.locator("[data-b=day]").click();
    await expect(page.locator("[data-b=day]")).toHaveAttribute("aria-pressed", "true");
  });
