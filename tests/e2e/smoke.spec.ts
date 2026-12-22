// Smoke test for the deployed site. Runs only with SITE_URL set (playwright.config.ts), never in `npm run e2e`:
//   SITE_URL=https://aman-yadav-ai.vercel.app npx playwright test tests/e2e/smoke.spec.ts
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const resume = JSON.parse(readFileSync("content/resume.json", "utf8"));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today's calendar date in Asia/Kolkata (the zone the footer date is written in), as a UTC midnight timestamp. */
function todayInKolkata(): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"));
}

test("h1 is the headline", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(resume.hero.headline.map((s: { t: string }) => s.t).join(""));
});

test("footer data date is within 2 days of today", async ({ page }) => {
  await page.goto("/");
  const text = await page.locator(".site-footer").getByText(/^Data refreshed /).textContent();
  const m = /^Data refreshed (\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(text?.trim() ?? "");
  expect(m, `footer text: ${text}`).not.toBeNull();
  expect(MONTHS).toContain(m![2]);
  const refreshed = Date.UTC(Number(m![3]), MONTHS.indexOf(m![2]), Number(m![1]));
  expect(Math.abs(todayInKolkata() - refreshed) / 86_400_000).toBeLessThanOrEqual(2);
});

test("the Gurugram clock shows", async ({ page }) => {
  await page.goto("/");
  const clock = page.locator("[data-clock]").first();
  await expect(clock).toBeVisible();
  await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
});

test("resume PDF returns 200", async ({ request }) => {
  const res = await request.get("/resume/aman-yadav-resume.pdf");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");
});

test("now line renders with api.github.com blocked", async ({ page }) => {
  let blocked = 0;
  await page.route("https://api.github.com/**", (r) => {
    blocked += 1;
    return r.abort();
  });
  await page.goto("/");
  const line = page.locator(".now-line");
  await expect(line).toBeVisible();
  await expect(line.locator(".sr-only")).toHaveText(/^\$ git log -1 → [\w.-]+: .+ · .+$/);
  // The island did try the live call, and the snapshot line stayed.
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(line.locator(".sr-only")).toHaveText(/^\$ git log -1 → [\w.-]+: .+ · .+$/);
});
