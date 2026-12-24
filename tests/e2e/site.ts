// The page under test. No test talks to the real GitHub: each says what GitHub answers, and by default it does not.
// Any script error, console error or refusal by the content security policy fails the test it happens in.
import { readFileSync } from "node:fs";
import { test as base, expect, type Page } from "@playwright/test";
import type { Snapshot } from "../../src/lib/snapshot.ts";

export { expect };
export const data = JSON.parse(readFileSync("data/github.json", "utf8")) as Snapshot;
export const PROJECTS = ["fin", "try", "rbi", "lum", "cha"] as const;
export const DATA_FILE = "https://raw.githubusercontent.com/**";
export const API = "https://api.github.com/**";

export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(`error: ${e.message}`));
      page.on("console", (m) => {
        // A failed request is what the offline tests ask for.
        if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) problems.push(`console: ${m.text()}`);
      });
      await page.route(DATA_FILE, (r) => r.fulfill({ status: 404 }));
      await page.route(API, (r) => r.fulfill({ status: 403, json: { message: "rate limit" } }));
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** Opens the page and waits until the first scene stands. `?still` shows every section in its finished state. */
export async function open(page: Page, query = "?still") {
  await page.goto(`/${query}`);
  await page.waitForSelector("body[data-ready]");
}
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Scrolls past everything once, so all that loads when it comes near has loaded. */
export async function walk(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.7) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    scrollTo(0, 0);
  });
}
/** Scrolls to where a card has just arrived, before the next one slides over it. */
export const arrive = (page: Page, id: string) =>
  page.locator(`#p-${id}`).evaluate((card) => {
    let y = card.parentElement!.getBoundingClientRect().top + scrollY;
    for (let e = card.previousElementSibling as HTMLElement | null; e; e = e.previousElementSibling as HTMLElement | null) y += e.offsetHeight + parseFloat(getComputedStyle(e).marginBottom);
    const top = parseFloat(getComputedStyle(card).top) || 60;
    scrollTo(0, y - top);
  });
/** Opens a project's tab: 0 Overview, 1 How it works, 2 Try it. Waits for the demo's own file. */
export async function tab(page: Page, id: string, n: number) {
  await arrive(page, id);
  await page.locator(`#t-${id}-${n}`).click();
  if (n === 2) await expect(page.locator(`#v-${id}-2 .d-${id}`)).toBeVisible();
  if (n === 1) await expect(page.locator(`#v-${id}-1 .nd`).first()).toBeVisible();
  await arrive(page, id); // the card may have grown
}
