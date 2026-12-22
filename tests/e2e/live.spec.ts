import type { Page } from "@playwright/test";
import type { Snapshot } from "../../src/lib/snapshot.ts";
import { API, DATA_FILE, data, expect, open, test } from "./site.ts";

const DAY = 86_400_000;
const later = new Date(Date.parse(data.at) + 60_000).toISOString();
/** Today's file with a change made to it. */
const daily = (change: (s: Snapshot) => void): Snapshot => {
  const s = structuredClone(data);
  s.at = later;
  change(s);
  return s;
};
const serve = (page: Page, body: unknown) => page.route(DATA_FILE, (r) => r.fulfill(typeof body === "string" ? { body } : { json: body }));
const items = (extra: object[] = []) => [
  ...extra,
  ...data.merged.map((m) => ({ repository_url: `https://api.github.com/repos/${m.r}`, number: m.n, closed_at: `${m.d}T00:00:00Z`, title: m.t })),
];
const github = (page: Page, extra: object[] = [], stars: unknown = 4321) => {
  const asked: string[] = [];
  return page
    .route(API, (r) => {
      asked.push(r.request().url());
      return r.fulfill({ json: r.request().url().includes("/search/") ? { items: items(extra) } : { stargazers_count: stars } });
    })
    .then(() => asked);
};
const star = (page: Page) => page.locator("[data-star]").first();
const settled = async (page: Page) => {
  await open(page, "?still&live");
  await page.waitForTimeout(1500);
};
const HOSTILE = "<img src=x onerror=alert(1)> new fix";
const built = async (page: Page) => {
  await open(page);
  return { star: await star(page).innerText(), total: await page.locator(".yr .tot b").innerText(), at: await page.locator("[data-at]").first().innerText() };
};

test("the daily file replaces the numbers, the chart and the date", async ({ page }) => {
  await serve(page, daily((s) => {
    s.act.recent.n[0] += 1000;
    s.act.recent.total += 1000;
    s.fin.tag = "v9.9.9";
    s.fin.prs = 999;
    for (const r in s.stars) s.stars[r] = 8000;
  }));
  await settled(page);
  await expect(star(page)).toHaveText("8k stars");
  await expect(page.locator('[data-fin="tag"]')).toHaveText("v9.9.9");
  await expect(page.locator('[data-fin="prs"]')).toHaveText("999");
  await expect(page.locator(".yr .tot b")).toHaveText((data.act.recent.total + 1000).toLocaleString("en-US"));
});

test("a daily file that is old, broken or empty changes nothing", async ({ page }) => {
  const before = await built(page);
  const bad: unknown[] = [
    { ...daily((s) => (s.fin.tag = "v9.9.9")), at: new Date(Date.parse(data.at) - DAY).toISOString() },
    daily((s) => (s.act.recent.total += 1)),
    daily((s) => (s.merged[0].u = "javascript:alert(1)")),
    daily((s) => (s.fin.tag = "<b>x</b>")),
    "",
    "not json",
    "[]",
    "null",
  ];
  for (const body of bad) {
    await page.unroute(DATA_FILE);
    await serve(page, body);
    await settled(page);
    expect(await star(page).innerText()).toBe(before.star);
    expect(await page.locator(".yr .tot b").innerText()).toBe(before.total);
    expect(await page.locator("[data-at]").first().innerText()).toBe(before.at);
  }
});

test("a newly merged fix appears by itself, as plain text, and stars refresh", async ({ page }) => {
  await github(page, [{ repository_url: "https://api.github.com/repos/a/b", number: 9, closed_at: `${data.at.slice(0, 10)}T00:00:00Z`, title: HOSTILE }]);
  await settled(page);
  const link = page.locator(".more a", { hasText: "new fix" });
  await expect(link).toHaveText(HOSTILE);
  await expect(link).toHaveAttribute("href", "https://github.com/a/b/pull/9");
  await expect(page.locator(".more img")).toHaveCount(0);
  await expect(star(page)).toHaveText("4.3k stars");
  await expect(page.locator("[data-at]").first()).toContainText("checked just now");
});

test("GitHub is asked once per session, and the answer is kept", async ({ page }) => {
  const asked = await github(page);
  await settled(page);
  const first = asked.length;
  expect(first).toBeGreaterThan(1);
  await settled(page);
  expect(asked.length).toBe(first);
  await expect(star(page)).toHaveText("4.3k stars");
});

test("the API limit, a junk answer and no network keep the built numbers", async ({ page, context }) => {
  const before = await built(page);
  for (const answer of [
    () => page.route(API, (r) => r.fulfill({ status: 403, json: {} })),
    () => page.route(API, (r) => r.fulfill({ json: { items: [null, { title: 5 }] } })),
    () => github(page, [], "many"),
    () => page.route(/^https:/, (r) => r.abort()),
  ]) {
    await page.evaluate(() => sessionStorage.clear());
    await page.unroute(API);
    await answer();
    await settled(page);
    expect(await star(page).innerText()).toBe(before.star);
    expect(await page.locator("[data-at]").first().innerText()).toBe(before.at);
  }
  await context.clearCookies();
});

test("junk left in session storage is ignored", async ({ page }) => {
  const before = await built(page);
  await page.evaluate(() => sessionStorage.setItem("github-live", '{"at":1,"merged":[{"t":"<b>"}],"stars":{}}'));
  await settled(page);
  expect(await star(page).innerText()).toBe(before.star);
});
