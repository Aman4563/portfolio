// Runs against a deployed site only (SITE_URL=...), after a deploy: the page is up, complete and without errors.
import { expect, test } from "@playwright/test";

test("the deployed page works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    // GitHub may answer with its rate limit, and the daily file may not exist yet: the page copes with both.
    if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text());
  });
  const r = await page.goto("/");
  expect(r?.status()).toBe(200);
  expect(r?.headers()["content-security-policy"]).toContain("script-src 'self'");
  await page.waitForSelector("body[data-ready]");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Aman Yadav");
  await expect(page.locator(".card")).toHaveCount(7);
  await page.locator("#k-try").click();
  await page.locator("#t-try-2").click();
  await expect(page.locator("#v-try-2 .d-try")).toBeVisible();
  for (const file of ["/og.png", "/favicon.svg", "/icon-180.png", "/resume/aman-yadav-resume.pdf", "/sitemap-index.xml", "/robots.txt"])
    expect((await page.request.get(file)).status(), file).toBe(200);
  expect((await page.request.get("/no-such-page")).status()).toBe(404);
  expect(errors).toEqual([]);
});
