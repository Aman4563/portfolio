import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const resume = JSON.parse(readFileSync("content/resume.json", "utf8"));
const snapshot = JSON.parse(readFileSync("data/github.json", "utf8"));
const latest = [...snapshot.commits]
  .filter((c: { message: string | null }) => c.message !== null)
  .sort((a: { date: string }, b: { date: string }) => Date.parse(b.date) - Date.parse(a.date))[0];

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
  await expect(page.locator("[data-galaxy-slot]")).toHaveCount(1);
});

test("now line survives blocked api.github.com", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator(".now-line")).toContainText(latest.repo);
  await expect(page.locator(".now-line")).toContainText("$ git log -1 →");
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
