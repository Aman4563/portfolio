import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { feedCommits } from "../../src/lib/github";
import { formatDate } from "../../src/lib/time";

const resume = JSON.parse(readFileSync("content/resume.json", "utf8"));
const snapshot = JSON.parse(readFileSync("data/github.json", "utf8"));
const policy = JSON.parse(readFileSync("content/policy.json", "utf8"));
const repos = (JSON.parse(readFileSync("content/repos.json", "utf8")).repos as { name: string }[]).map((r) => r.name);
// The same filter as the activity feed: real message, copy-safe, no merge commits.
const latest = feedCommits(snapshot.commits, policy.bannedWords, 1)[0];

test("h1 equals the joined headline segments", async ({ page }) => {
  await page.goto("/");
  const expected = resume.hero.headline.map((s: { t: string }) => s.t).join("");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(expected);
});

test("kicker names the company", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".hero .kicker")).toContainText("Ethara AI");
  await expect(page.locator(".hero .kicker")).toContainText("Gurugram, India");
});

test("buttons and chips", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "See the work →" })).toHaveAttribute("href", "#runs");
  const hero = page.locator(".hero");
  await expect(hero.getByRole("link", { name: "Resume" })).toHaveAttribute("href", resume.resumePdf);
  await expect(hero.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", resume.linkedin);
  await expect(hero.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", resume.github);
  await expect(hero).toContainText("Open to new roles");
  // The hero's visual is the commit signal; the galaxy moved to the Knowledge map block below Runs.
  await expect(hero.locator("[data-signal]")).toHaveCount(1);
  await expect(hero.locator("[data-galaxy-slot]")).toHaveCount(0);
  await expect(page.locator("#knowledge-map [data-galaxy-slot]")).toHaveCount(1);
});

test("now line survives blocked api.github.com", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator(".now-line")).toContainText(`${latest.repo}: ${latest.message}`);
  await expect(page.locator(".now-line")).toContainText("$ git log -1 →");
});

test("without JavaScript the now line shows the commit's absolute date", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: test.info().project.use.baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const time = page.locator(".now-line .sr-only time");
    await expect(time).toHaveAttribute("datetime", latest.date);
    await expect(time).toHaveText(formatDate(latest.date));
    await expect(page.locator(".now-line")).not.toContainText(/ ago|just now/);
  } finally {
    await context.close();
  }
});

test("the live swap skips merge commits", async ({ page }) => {
  const now = Date.now();
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      json: [
        rawCommit("d", "Merge pull request #1 from Aman4563/release-1", new Date(now)),
        rawCommit("e", "Merge branch 'main' into release-1", new Date(now - 500)),
        rawCommit("f", "Newer real live commit", new Date(now - 1000)),
      ],
    }),
  );
  await page.goto("/");
  const line = page.locator(".now-line");
  await expect(line).toContainText("Newer real live commit");
  await expect(line).not.toContainText("Merge");
});

test("a live commit dated in the future reads just now", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: [rawCommit("g", "Commit from a fast clock", new Date(Date.now() + 10 * 60_000))] }),
  );
  await page.goto("/");
  await expect(page.locator(".now-line .sr-only")).toHaveText(/Commit from a fast clock · just now$/);
});

test("the now line and the push feed share one set of live calls", async ({ page }) => {
  const urls: string[] = [];
  await page.route("https://api.github.com/**", (r) => {
    urls.push(r.request().url());
    return r.fulfill({ json: [] });
  });
  await page.goto("/");
  await expect.poll(() => urls.length).toBeGreaterThan(0);
  await page.locator("#activity .feed").scrollIntoViewIfNeeded();
  await expect(page.locator("#activity astro-island[ssr]")).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect([...urls].sort()).toEqual(
    repos.map((r) => `https://api.github.com/repos/${policy.login}/${r}/commits?author=${policy.login}&per_page=5`).sort(),
  );
});

test("now line swaps in newer live data", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      json: [{ sha: "f".repeat(40), commit: { message: "Newer live commit", author: { date: new Date().toISOString() } }, html_url: "https://github.com/Aman4563/x/commit/f" }],
    }),
  );
  await page.goto("/");
  await expect(page.locator(".now-line")).toContainText("Newer live commit");
  await expect(page.locator(".now-line")).toContainText(/seconds? ago|now|minutes? ago/);
});

test("copy button writes the email to the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const btn = page.locator(".hero button[data-copy]");
  await expect(btn).toHaveText("Copy");
  await btn.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("amanyadavmhow2@gmail.com");
  await expect(btn).toHaveText("Copied");
  await expect(page.locator(".hero [data-copy-status]")).toHaveAttribute("aria-live", "polite");
  await expect(btn).toHaveText("Copy", { timeout: 4000 });
});

test("stats strip shows the metrics and github counts", async ({ page }) => {
  await page.goto("/");
  const stats = page.locator(".stats-wrap");
  for (const v of ["98%", "$100K+", "30%", "50%+"]) await expect(stats).toContainText(v);
  await expect(stats).toContainText(resume.metricsNote);
  for (const l of ["commits in the last 12 months", "merged pull requests", "releases shipped"])
    await expect(stats).toContainText(l);
  const repos = Object.values(snapshot.repos) as { commitsLastYear: number; mergedPrs: number; releases: { count: number } }[];
  const sum = (f: (r: (typeof repos)[number]) => number) => repos.reduce((a, r) => a + f(r), 0);
  const counts = await stats.locator("[data-count]").evaluateAll((els) => els.map((e) => e.getAttribute("data-count")));
  expect(counts).toEqual([
    "98", "100", "30", "50",
    String(sum((r) => r.commitsLastYear)),
    String(sum((r) => r.mergedPrs) + snapshot.externalPrs.length),
    String(sum((r) => r.releases.count)),
  ]);
});

test("numeric text in hero and stats carries provenance", async ({ page }) => {
  await page.goto("/");
  const bad = await page.locator(".hero, .stats-wrap").evaluateAll((roots) => {
    const out: string[] = [];
    for (const root of roots)
      for (const el of root.querySelectorAll("*:not(script):not(style)")) {
        const own = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("");
        if (/\d/.test(own) && !el.closest("[data-src]")) out.push(el.outerHTML.slice(0, 80));
      }
    return out;
  });
  expect(bad).toEqual([]);
});

test("no horizontal scroll at 390px with hero", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

const rawCommit = (sha: string, message: string, date: Date) => ({
  sha: sha.repeat(40).slice(0, 40),
  commit: { message, author: { date: date.toISOString() } },
  html_url: `https://github.com/Aman4563/x/commit/${sha}`,
});

for (const width of [1280, 390]) {
  test(`now line causes no layout shift (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const long = "Rework the evaluation harness so graders resist reward hacking across every long-horizon agent task and report ".padEnd(120, "x");
    await page.route("https://api.github.com/**", (r) =>
      r.fulfill({ json: [rawCommit("a", long, new Date())] }),
    );
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const top = async () => (await page.locator(".stats-wrap").boundingBox())!.y;
    const before = await top();
    await expect(page.locator(".now-line")).toContainText("Rework the evaluation harness", { timeout: 4000 });
    await page.waitForTimeout(4000);
    expect(Math.abs((await top()) - before)).toBeLessThan(0.5);
  });
}

test("now line ignores live commits that fail the copy filter", async ({ page }) => {
  const now = Date.now();
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      json: [
        rawCommit("b", "Add Claude agent", new Date(now)),
        rawCommit("c", "Older safe live commit", new Date(now - 1000)),
      ],
    }),
  );
  await page.goto("/");
  const line = page.locator(".now-line");
  await expect(line).toContainText("Older safe live commit");
  await expect(line).not.toContainText("Claude");
});

test("page text carries no banned words", async ({ page }) => {
  await page.goto("/");
  const text = await page.evaluate(() => document.body.innerText);
  expect(text).not.toMatch(/\b(GPT|ChatGPT|Gemini|Claude|OpenAI|Anthropic|Grok|xAI|Llama|Mistral|Qwen|DeepSeek)\b/i);
});
