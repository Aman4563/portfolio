import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const snapshot = JSON.parse(readFileSync("data/github.json", "utf8"));
const yearSum = (Object.values(snapshot.repos) as { commitsLastYear: number }[]).reduce((a, r) => a + r.commitsLastYear, 0);

const raw = (sha: string, message: string, date: Date) => ({
  sha: sha.repeat(40).slice(0, 40),
  commit: { message, author: { date: date.toISOString() } },
  html_url: `https://github.com/Aman4563/x/commit/${sha}`,
});

test("heatmap has 365 cells whose counts add up to the snapshot", async ({ page }) => {
  await page.goto("/");
  const cells = page.locator("#activity svg.heatmap .hm-cell");
  await expect(cells).toHaveCount(365);
  const titles = await cells.locator("title").allTextContents();
  const total = titles.reduce((a, t) => a + Number(t.match(/^([\d,]+) commits? on /)![1].replace(/,/g, "")), 0);
  expect(total).toBe(yearSum);
});

test("heatmap has an accessible name and a text summary", async ({ page }) => {
  await page.goto("/");
  const label = `${yearSum.toLocaleString("en-US")} commits in the last 12 months`;
  await expect(page.locator("#activity svg.heatmap")).toHaveAttribute("aria-label", new RegExp(label));
  await expect(page.locator("#activity .hm-summary")).toContainText(label);
});

test("feed has at most 8 items, each message within 73 characters", async ({ page }) => {
  await page.goto("/");
  const items = page.locator("#activity .feed-row");
  expect(await items.count()).toBeGreaterThan(0);
  expect(await items.count()).toBeLessThanOrEqual(8);
  for (const m of await items.locator(".feed-msg").allTextContents()) expect(m.length).toBeLessThanOrEqual(73);
});

test("feed truncates: no row is wider than the viewport at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const row of await page.locator("#activity .feed-row").all()) {
    const b = (await row.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("heatmap scrolls inside its own container, at the latest weeks", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const box = page.locator("#activity .hm-scroll");
  expect(await box.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  const c = (await box.boundingBox())!;
  const last = (await page.locator("#activity .heatmap .hm-cell").last().boundingBox())!;
  expect(last.x).toBeGreaterThanOrEqual(c.x);
  expect(last.x + last.width).toBeLessThanOrEqual(c.x + c.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("language legend percentages add up to 100", async ({ page }) => {
  await page.goto("/");
  const pcts = await page.locator("#activity .lang-pct").allTextContents();
  expect(pcts.length).toBeGreaterThan(1);
  const sum = pcts.reduce((a, t) => a + Number(t.replace(/[^\d.]/g, "")), 0);
  expect(Math.abs(sum - 100)).toBeLessThanOrEqual(1);
});

test("feed shows live commits but never one that fails the copy filter", async ({ page }) => {
  const now = Date.now();
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: [raw("d", "Add Claude agent", new Date(now)), raw("e", "Older safe live commit", new Date(now - 1000))] }),
  );
  await page.goto("/");
  await page.locator("#activity .feed").scrollIntoViewIfNeeded();
  await expect(page.locator("#activity .feed")).toContainText("Older safe live commit");
  await expect(page.locator("#activity")).not.toContainText("Add Claude agent");
});

test("feed survives a blocked api and keeps the snapshot rows", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) => r.abort());
  await page.goto("/");
  await page.locator("#activity .feed").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  expect(await page.locator("#activity .feed-row").count()).toBeGreaterThan(0);
});

test("live refresh does not shift layout", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: [raw("f", "Live commit ".padEnd(130, "x"), new Date())] }),
  );
  await page.goto("/");
  const feed = page.locator("#activity .feed");
  await feed.scrollIntoViewIfNeeded();
  const h = (await feed.boundingBox())!.height;
  await expect(page.locator("#activity .feed")).toContainText("Live commit");
  expect(Math.abs((await feed.boundingBox())!.height - h)).toBeLessThan(0.5);
});

const ABS = /^\d{1,2} [A-Z][a-z]{2} \d{4}$/;

test("without JS the feed shows absolute dates", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("http://localhost:4321/");
  const times = await page.locator("#activity .feed-time").allTextContents();
  expect(times.length).toBeGreaterThan(0);
  for (const t of times) expect(t).toMatch(ABS);
  await ctx.close();
});

test("two days after the build no row claims hours ago", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) => r.abort());
  const later = new Date(Date.parse(snapshot.fetchedAt) + 2 * 86400_000);
  await page.clock.setFixedTime(later);
  await page.goto("/");
  await page.locator("#activity .feed").scrollIntoViewIfNeeded();
  const rows = page.locator("#activity .feed-time");
  await expect(rows.first()).toHaveText(/ago$/);
  for (const t of await rows.allTextContents()) expect(t).not.toMatch(/hours? ago|just now|minutes? ago/);
  await expect(rows.first()).toHaveText("2 days ago");
});

test("feed lists no merge commits", async ({ page }) => {
  await page.goto("/");
  for (const m of await page.locator("#activity .feed-msg").allTextContents()) expect(m).not.toMatch(/^Merge (pull request|main|branch)/);
});
