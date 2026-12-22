import type { Page } from "@playwright/test";
import { prUrl, type Snapshot } from "../../src/lib/snapshot.ts";
import { API, DATA_FILE, data, expect, open, overflow, test } from "./site.ts";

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
  return { star: await star(page).innerText(), total: await page.locator(".yr .tot b").innerText(), at: await page.locator("[data-counted]").first().innerText() };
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
    expect(await page.locator("[data-counted]").first().innerText()).toBe(before.at);
  }
});

test("a newly merged fix appears by itself, as plain text, and stars refresh", async ({ page }) => {
  await github(page, [{ repository_url: "https://api.github.com/repos/a/b", number: 9, closed_at: `${data.at.slice(0, 10)}T00:00:00Z`, title: HOSTILE }]);
  await settled(page);
  const link = page.locator("#since a", { hasText: "new fix" });
  await expect(link).toHaveText(HOSTILE);
  await expect(link).toHaveAttribute("href", "https://github.com/a/b/pull/9");
  await expect(page.locator("#since img")).toHaveCount(0);
  await expect(star(page)).toHaveText("4.3k stars");
  await expect(page.locator("[data-counted]").first()).toContainText("checked just now");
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
    expect(await page.locator("[data-counted]").first().innerText()).toBe(before.at);
  }
  await context.clearCookies();
});

test("junk left in session storage is ignored", async ({ page }) => {
  const before = await built(page);
  await page.evaluate(() => sessionStorage.setItem("github-live", '{"at":1,"merged":[{"t":"<b>"}],"stars":{}}'));
  await settled(page);
  expect(await star(page).innerText()).toBe(before.star);
});

const LONG = `fix(core): ${"a very long title that keeps going ".repeat(6)}${"x".repeat(80)}`;
/** The fixes that have a card, plus `n` newer ones. */
const since = async (page: Page, n: number) => {
  await open(page);
  const carded = await page.locator(".ofx a").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).href));
  return daily((s) => {
    const repo = s.merged[0].r;
    s.merged = s.merged.filter((m) => carded.includes(m.u));
    for (let i = 0; i < n; i++) s.merged.push({ r: repo, n: 9000 + i, d: s.at.slice(0, 10), t: i % 3 ? `[tag] Fix number ${i}` : LONG, u: prUrl(repo, 9000 + i) });
  });
};

for (const width of [320, 390, 1440])
  test(`"Merged since" holds with 0, 1, 4 and 30 fixes and long titles, at ${width}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    for (const n of [0, 1, 4, 30]) {
      await page.unroute(DATA_FILE);
      await serve(page, await since(page, n));
      await settled(page);
      const box = page.locator("#since");
      const rows = box.locator("li");
      await expect(rows).toHaveCount(n);
      if (n === 0) {
        await expect(box).toBeHidden();
        continue;
      }
      await expect(box.locator("li:visible")).toHaveCount(Math.min(4, n));
      await expect(rows.first().locator("a")).not.toContainText("fix(core)");
      const fits = async () => {
        expect(await overflow(page), `${n} at ${width}`).toBeLessThanOrEqual(0);
        const bad = await rows.evaluateAll((l) => l.filter((e) => e.checkVisibility() && (e.scrollWidth > e.clientWidth || e.getBoundingClientRect().height > 230)).length);
        expect(bad, `rows that spill or tower, ${n} at ${width}`).toBe(0);
      };
      await fits();
      const across = new Set(await box.locator("li:visible").evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().x))));
      expect(across.size).toBe(width > 860 && n > 1 ? 2 : 1);
      const button = box.locator("button");
      if (n <= 4) {
        await expect(button).toBeHidden();
        continue;
      }
      await expect(button).toHaveText("Show 26 more");
      await button.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(box.locator("li:visible")).toHaveCount(30);
      await fits();
      await button.click();
      await expect(box.locator("li:visible")).toHaveCount(4);
    }
  });

test("the browser writes the same rows as the build", async ({ page }) => {
  const list = page.locator("#since-list");
  const plain = () =>
    list.evaluate((e) =>
      [...e.querySelectorAll("*")].map((x) => [x.tagName, ...[...x.attributes].map((a) => `${a.name}=${a.value}`).sort(), x.children.length ? "" : x.textContent].join(" ")),
    );
  await open(page);
  const before = await plain();
  await serve(page, daily((s) => (s.fin.tag = "v9.9.9")));
  await settled(page);
  await expect(page.locator('[data-fin="tag"]')).toHaveText("v9.9.9");
  expect(await plain()).toEqual(before);
});

test("newer numbers never write into a demo", async ({ page }) => {
  await serve(page, daily((s) => (s.fin.tag = "v9.9.9")));
  await github(page);
  await open(page, "?still&live&v=2");
  await expect(page.locator("#v-cha-2 .d-cha")).toBeVisible();
  await expect(page.locator("[data-counted]").first()).toContainText("checked just now");
  for (const text of await page.locator('.card [role="tabpanel"]').allInnerTexts()) expect(text).not.toContain("GitHub numbers");
});
