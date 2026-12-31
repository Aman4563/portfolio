import type { Page } from "@playwright/test";
import policy from "../../content/policy.json" with { type: "json" };
import { prUrl, type Merged, type Snapshot } from "../../src/lib/snapshot.ts";
import { askedFor, starSearch } from "../unit/sample.ts";
import { API, DATA_FILE, PROJECTS, arrive, data, expect, open, overflow, test } from "./site.ts";

const DAY = 86_400_000;
const later = new Date(Date.parse(data.at) + 60_000).toISOString();
/** Today's file with a change made to it. */
const daily = (change: (s: Snapshot) => void, at = later): Snapshot => {
  const s = structuredClone(data);
  s.at = at;
  for (const k of Object.keys(s.read) as (keyof Snapshot["read"])[]) s.read[k] = at;
  for (const p of Object.values(s.act)) p.at = at;
  change(s);
  return s;
};
const serve = (page: Page, body: unknown) => page.route(DATA_FILE, (r) => r.fulfill(typeof body === "string" ? { body } : { json: body }));
const items = (extra: object[] = [], fixes: Merged[] = data.merged) => [
  ...extra,
  ...fixes.map((m) => ({ repository_url: `https://api.github.com/repos/${m.r}`, number: m.n, closed_at: `${m.d}T00:00:00Z`, title: m.t, id: m.id })),
];
/** What GitHub says of the fixes, and of the stars of every project asked for; it knows nothing of a fix's lines. */
const github = (page: Page, extra: object[] = [], stars: unknown = 900_000, fixes?: Merged[]) => {
  const asked: string[] = [];
  return page
    .route(API, (r) => {
      const url = r.request().url();
      asked.push(url);
      if (url.includes("/search/issues?")) return r.fulfill({ json: { items: items(extra, fixes) } });
      return r.fulfill({ json: url.includes("/search/repositories?") ? starSearch(url, () => ({ stargazers_count: stars })) : {} });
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
    for (const r in s.stars) s.stars[r] = 900_000; // more than any of them has, so none seems to fall
  }));
  await settled(page);
  await expect(star(page)).toHaveText("900k stars");
  await expect(page.locator('[data-fin="tag"]')).toHaveText("v9.9.9");
  await expect(page.locator('[data-fin="prs"]')).toHaveText("999");
  await expect(page.locator(".yr .tot b")).toHaveText((data.act.recent.total + 1000).toLocaleString("en-US"));
});

const DATE = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

for (const width of [390, 1440])
  test(`numbers that could not be read lately keep their own date, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const at = new Date(Date.parse(data.at) + 5 * DAY).toISOString();
    await page.clock.setFixedTime(at);
    await serve(page, on(at, (s) => {
      s.act.recent.at = data.at;
      s.fin.tag = "v9.9.9";
    }));
    await github(page);
    await settled(page);
    await expect(page.locator('[data-fin="tag"]')).toHaveText("v9.9.9");
    const note = page.locator("[data-note]");
    await expect(note).toContainText(`Public GitHub count on ${DATE(data.at)}.`);
    await expect(page.locator("[data-counted]").first()).toHaveText(`Stars and merged fixes checked just now. Other GitHub numbers from ${DATE(data.at)}.`);
    await page.locator('.rgx [data-k="2025"]').click();
    await expect(note).toContainText(`Public GitHub count on ${DATE(at)}.`);
  });

test("a daily file from the future changes nothing, and no date is after today", async ({ page }) => {
  const before = await built(page);
  await serve(page, on(new Date(Date.now() + 3_600_000).toISOString(), (s) => (s.fin.tag = "v9.9.9")));
  await settled(page);
  await expect(page.locator('[data-fin="tag"]')).not.toHaveText("v9.9.9");
  await expect(page.locator("[data-counted]").first()).toHaveText(before.at);
  // A visitor whose clock is two days behind.
  const today = new Date(Date.parse(data.at) - 2 * DAY).toISOString();
  await page.clock.setFixedTime(today);
  await settled(page);
  await expect(page.locator("[data-note]")).toContainText(`count on ${DATE(today)}.`);
  await expect(page.locator("[data-counted]").first()).toHaveText(`GitHub numbers from ${DATE(today)}.`);
});

test("the word filter also covers the daily file", async ({ page }) => {
  const word = policy.bannedWords[0];
  const owner = policy.excludeOwners[0];
  const day = data.at.slice(0, 10);
  const fix = (r: string, n: number, t: string) => ({ r, n, d: day, t, u: prUrl(r, n) });
  await serve(page, daily((s) => {
    s.fin.tag = "v9.9.9";
    s.merged.push(fix("a/named", 9001, `Add ${word} support`), fix("a/plain", 9002, "Add a quiet mode"), fix(`a/${word}-kit`, 9003, "Fix a typo"), fix(`${owner}-labs/x`, 9004, "Fix a crash"));
  }));
  await settled(page);
  await expect(page.locator('[data-fin="tag"]')).toHaveText("v9.9.9");
  const list = page.locator("#since-list");
  await expect(list.locator('a[href$="/pull/9002"]')).toHaveText("Add a quiet mode");
  await expect(list.locator('a[href$="/pull/9001"]')).toHaveText("Read the change");
  await expect(list.locator('a[href$="/pull/9003"], a[href$="/pull/9004"]')).toHaveCount(0);
  expect((await list.innerHTML()).toLowerCase()).not.toContain(word.toLowerCase());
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
  await expect(star(page)).toHaveText("900k stars");
  await expect(page.locator("[data-counted]").first()).toContainText("checked just now");
});

test("the stars of 45 projects are all checked", async ({ page }) => {
  // A daily file with these projects only, so it does not matter how many the page was built with.
  const fixes = Array.from({ length: Math.max(45, data.merged.length) }, (_, i): Merged => {
    const r = `owner-${100 + (i % 45)}/project-${100 + (i % 45)}`;
    return { r, n: i + 1, d: data.merged[0].d, t: `Fix number ${i + 1}`, u: prUrl(r, i + 1), id: i + 1 };
  });
  await serve(page, daily((s) => {
    s.merged = fixes;
    s.stars = Object.fromEntries(fixes.map((m) => [m.r, 100]));
  }));
  const asked = await github(page, [], 900_000, fixes);
  await settled(page);
  await expect(page.locator("[data-counted]").first()).toContainText("checked just now");
  expect(new Set(asked.flatMap(askedFor)).size).toBe(45);
});

test("the page says \"just now\" only when the stars were really fetched", async ({ page }) => {
  const before = await built(page);
  const says = page.locator("[data-counted]").first();
  // The list of fixes arrives, and every star request is refused.
  await page.route(API, (r) => r.fulfill(r.request().url().includes("/search/issues?") ? { json: { items: items() } } : { status: 403, json: { message: "rate limit" } }));
  await settled(page);
  expect(await star(page).innerText()).toBe(before.star);
  await expect(says).toHaveText(before.at);
  // The same answer, read back from this session.
  await settled(page);
  await expect(says).toHaveText(before.at);
  await page.evaluate(() => sessionStorage.clear());
  await page.unroute(API);
  await github(page);
  await settled(page);
  await expect(says).toHaveText(/^Stars and merged fixes checked just now\. Other GitHub numbers from \d+ \w+ \d{4}\.$/);
});

test("GitHub is asked once per session, and the answer is kept", async ({ page }) => {
  const asked = await github(page);
  await settled(page);
  const first = asked.length;
  expect(first).toBeGreaterThan(1);
  await settled(page);
  expect(asked.length).toBe(first);
  await expect(star(page)).toHaveText("900k stars");
});

test("an answer kept from earlier in the session gives way to a newer daily file", async ({ page }) => {
  await github(page);
  await settled(page);
  await expect(star(page)).toHaveText("900k stars");
  await page.unroute(DATA_FILE);
  await serve(page, daily((s) => {
    for (const r in s.stars) s.stars[r] = 950_000;
  }, new Date().toISOString()));
  await settled(page);
  await expect(star(page)).toHaveText("950k stars");
  await expect(page.locator("[data-counted]").first()).toHaveText(/^GitHub numbers from /);
});

test("the API limit, a junk answer and no network keep the built numbers", async ({ page, context }) => {
  const before = await built(page);
  for (const answer of [
    () => page.route(API, (r) => r.fulfill({ status: 403, json: {} })),
    () => page.route(API, (r) => r.fulfill({ json: { items: [null, { title: 5 }] } })),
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

test("one repository that answers oddly keeps its stars, and the rest still refresh", async ({ page }) => {
  const before = await built(page);
  await github(page, [{ repository_url: "https://api.github.com/repos/a/b", number: 9, id: 1, closed_at: data.at, title: "Something new" }], "many");
  await settled(page);
  expect(await star(page).innerText()).toBe(before.star);
  await expect(page.locator("#since a", { hasText: "Something new" })).toBeVisible();
});

/** What a page built today meets later: the daily file of that day. */
const on = (at: string, act: (s: Snapshot) => void) => daily(act, at);
const filled = (n: number, each = 1) => Array(n).fill(each) as number[];
const whole2026 = (s: Snapshot) => {
  const last = s.act["2026"];
  const n = [...last.n, ...filled(365 - last.n.length)];
  s.act["2026"] = { ...last, n, total: n.reduce((a, b) => a + b) };
};

for (const width of [320, 390, 1440])
  test(`a new year gets its own button, and October 2027 reads well, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const at = "2027-10-15T06:00:00.000Z";
    await page.clock.setFixedTime(at);
    await serve(page, on(at, (s) => {
      s.act.recent = { at, total: 365, commits: 300, prs: 40, issues: 25, from: "2026-10-16", n: [...filled(20), 40, ...filled(344)] };
      s.act.recent.total = 404;
      whole2026(s);
      s.act["2027"] = { at, total: 288, commits: 200, prs: 48, issues: 40, from: "2027-01-01", n: filled(288) };
    }));
    await settled(page);
    const buttons = page.locator(".rgx button");
    await expect(buttons).toHaveText(["Last 12 months", "2027", "2026", "2025", "2024", "2023"]);
    await expect(page.locator(".yr .tot")).toContainText("contributions in the last 12 months");
    for (const b of await buttons.all()) {
      await b.click();
      await expect(b).toHaveAttribute("aria-pressed", "true");
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const row = (await page.locator(".rgx").boundingBox())!;
    const card = (await page.locator(".city").boundingBox())!;
    expect(row.x + row.width).toBeLessThanOrEqual(card.x + card.width);
    // The label of a tall block at the left stays clear of the buttons.
    await buttons.first().click();
    const tip = (await page.locator(".city .tip").boundingBox())!;
    expect(tip.y).toBeGreaterThanOrEqual(row.y + row.height);
  });

test("a year with nothing in it yet draws an empty chart and does not trip the keyboard", async ({ page }) => {
  const at = "2027-01-01T01:30:00.000Z";
  await page.clock.setFixedTime(at);
  await serve(page, on(at, (s) => {
    whole2026(s);
    const n = [...s.act.recent.n, ...filled(123 - s.act.recent.n.length)];
    s.act.recent = { ...s.act.recent, n, total: n.reduce((a, b) => a + b) };
    s.act["2027"] = { at, total: 0, commits: 0, prs: 0, issues: 0, from: "2027-01-01", n: [0] };
  }));
  await settled(page);
  await page.locator('.rgx [data-k="2027"]').click();
  await expect(page.locator(".yr .tot b")).toHaveText("0");
  await expect(page.locator("[data-kinds]")).toBeHidden();
  const chart = page.locator(".city canvas");
  await expect(chart).toHaveAttribute("aria-label", "0 contributions, 2027.");
  await chart.focus();
  await page.keyboard.press("ArrowRight");
  await page.locator('[data-b="day"]').click();
  await page.locator('.rgx [data-k="recent"]').click();
  await expect(page.locator(".yr .tot b")).not.toHaveText("0");
});

test("a year GitHub gives no details for says so", async ({ page }) => {
  await open(page);
  await page.locator('.rgx [data-k="2024"]').click();
  await expect(page.locator("[data-kinds]")).toBeVisible();
  await expect(page.locator(".yr .fc, .yr .tot").first()).toBeVisible();
  await page.locator('.rgx [data-k="2025"]').click();
  await expect(page.locator("[data-kinds]")).toBeHidden();
});

test("junk left in session storage is ignored", async ({ page }) => {
  const before = await built(page);
  await page.evaluate(() => sessionStorage.setItem("github-live", '{"at":1,"merged":[{"t":"<b>"}],"stars":{}}'));
  await settled(page);
  expect(await star(page).innerText()).toBe(before.star);
});

const PAGE = (url: URL) => url.hostname === "localhost" && url.pathname === "/";
const LONG = "x".repeat(300);
const WORDS = "a very long title that keeps going ".repeat(9).slice(0, 299);
/** The fixes that have a card, plus `n` newer ones. The page starts from the carded ones alone: however many real fixes
 * there are by now, the list only grows. */
const since = async (page: Page, n: number) => {
  await open(page);
  const carded = await page.locator(".ofx a").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).href));
  await page.unroute(PAGE);
  await page.route(PAGE, async (r) => {
    const answer = await r.fetch();
    const html = (await answer.text()).replace(/(id="github-data">)([^<]*)/, (_, tag, json) => {
      const s = JSON.parse(json) as Snapshot;
      return tag + JSON.stringify({ ...s, merged: s.merged.filter((m) => carded.includes(m.u)) }).replace(/</g, "\\u003c");
    });
    await r.fulfill({ response: answer, body: html });
  });
  return daily((s) => {
    const repo = s.merged[0].r;
    s.merged = s.merged.filter((m) => carded.includes(m.u));
    for (let i = 0; i < n; i++) s.merged.push({ r: repo, n: 9000 + i, d: s.at.slice(0, 10), t: [LONG, WORDS, `[tag] Fix number ${i}`][i % 3], u: prUrl(repo, 9000 + i) });
  });
};

for (const width of [320, 390, 1440])
  test(`"More merged fixes" holds with 0, 1, 4 and 30 fixes and long titles, at ${width}`, async ({ page }) => {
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
      const long = rows.first().locator("a");
      await expect(long).toHaveText(`X${LONG.slice(1)}`);
      // One word of 300 letters breaks inside the row: more than one line, three at most, nothing past the edge.
      const shape = await long.evaluate((a) => {
        const row = a.closest("li")!.getBoundingClientRect();
        const box = a.getBoundingClientRect();
        return { lines: Math.round(box.height / parseFloat(getComputedStyle(a).lineHeight)), out: box.right - row.right };
      });
      expect(shape.lines, `lines at ${width}`).toBeGreaterThanOrEqual(2);
      expect(shape.lines, `lines at ${width}`).toBeLessThanOrEqual(3);
      expect(shape.out).toBeLessThanOrEqual(0);
      const fits = async () => {
        expect(await overflow(page), `${n} at ${width}`).toBeLessThanOrEqual(0);
        const bad = await rows.evaluateAll((l) => l.filter((e) => e.checkVisibility() && (e.scrollWidth > e.clientWidth || e.getBoundingClientRect().height > 300)).length);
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

/** The sentence above the fixes, and what a visitor can count below it. */
const counted = (page: Page) =>
  page.locator("#open").evaluate((e) => {
    const links = [...e.querySelectorAll<HTMLAnchorElement>(".ofx a, #since-list a")].map((a) => a.href);
    return { says: e.querySelector("[data-fixes]")?.textContent ?? "nothing", fixes: new Set(links).size, projects: new Set(links.map((u) => u.split("/pull/")[0])).size };
  });

test("the number of merged fixes is the number of fixes on the page, also after newer ones arrive", async ({ page }) => {
  await open(page);
  const before = await counted(page);
  expect(before.says).toBe(`${before.fixes} fixes merged in ${before.projects} projects.`);
  await expect(page.getByText(before.says)).toBeVisible();
  await serve(page, daily((s) => {
    for (const [r, n] of [["new/project", 1], ["new/project", 2], [s.merged[0].r, 9001]] as const) s.merged.push({ r, n, d: s.at.slice(0, 10), t: `Fix ${n}`, u: prUrl(r, n) });
  }));
  await settled(page);
  const after = await counted(page);
  expect(after).toEqual({ says: `${before.fixes + 3} fixes merged in ${before.projects + 1} projects.`, fixes: before.fixes + 3, projects: before.projects + 1 });
  await expect(page.locator("#since h3")).toHaveText("More merged fixes");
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
  await expect(page.locator("[data-counted]").first()).toContainText("checked just now");
  for (const id of PROJECTS) {
    await arrive(page, id);
    await expect(page.locator(`#v-${id}-2 .d-${id}`)).toBeVisible();
    expect(await page.locator(`#v-${id}-2`).innerText(), id).not.toContain("GitHub numbers");
  }
});
