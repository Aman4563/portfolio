import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { isCopySafe } from "../../src/lib/copy";

const policy = JSON.parse(readFileSync("content/policy.json", "utf8"));

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("summary opens from the top bar, Esc closes and returns focus", async ({ page }) => {
  await page.goto("/");
  const opener = page.locator("#summary-open");
  const dialog = page.locator("#summary-dialog");
  await opener.click();
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest("#summary-dialog"))).toBe(true);
  await expect(dialog).toContainText("since Feb 2024");
  await expect(dialog.locator("h3")).toContainText(["Core skills", "Results at Ethara AI", "Projects"]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("backdrop click and Close button close it", async ({ page }) => {
  await page.goto("/");
  await page.locator("#summary-open").click();
  await page.mouse.click(4, 4);
  await expect(page.locator("#summary-dialog")).toBeHidden();
  await page.locator("#summary-open").click();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("#summary-dialog")).toBeHidden();
  await expect(page.locator("#summary-open")).toBeFocused();
});

test("Copy as text puts the brief on the clipboard", async ({ page }) => {
  await page.goto("/");
  await page.locator("#summary-open").click();
  await page.getByRole("button", { name: "Copy as text" }).click();
  await expect(page.locator("[data-summary-status]")).toHaveText("Copied");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.startsWith("Aman Yadav")).toBe(true);
  expect(clip).toContain("Lumen AI Notes");
  expect(isCopySafe(clip, policy)).toBe(true);
});

test("copy falls back to selecting the text when the clipboard rejects", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) } });
  });
  await page.goto("/");
  await page.locator("#summary-open").click();
  await page.getByRole("button", { name: "Copy as text" }).click();
  await expect(page.locator("[data-summary-status]")).toContainText("Could not copy");
  expect(await page.evaluate(() => String(window.getSelection()))).toContain("Aman Yadav");
});

test("duration is refreshed on open from data-since", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-duration]")!;
    el.dataset.since = "2020-01";
  });
  await page.locator("#summary-open").click();
  await expect(page.locator("[data-duration]")).toContainText("yr");
  await expect(page.locator("[data-duration]")).not.toHaveText(/^[0-2] yr /);
  await page.getByRole("button", { name: "Copy as text" }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toMatch(/since Feb 2024 \([6-9] yr/);
});

test("contact section links, clock and copy", async ({ page, request }) => {
  await page.goto("/");
  const c = page.locator("#contact");
  await expect(c).toContainText("Let's talk.");
  await expect(c).toContainText("Open to new roles.");
  await expect(c.locator('a[href="https://www.linkedin.com/in/aman4563"]')).toBeVisible();
  await expect(c.locator('a[href="https://github.com/Aman4563"]')).toBeVisible();
  const resume = c.locator('a[href="/resume/aman-yadav-resume.pdf"]');
  await expect(resume).toBeVisible();
  expect((await request.get("/resume/aman-yadav-resume.pdf")).status()).toBe(200);
  await expect(c.locator("[data-clock]")).toHaveText(/^\d\d:\d\d$/);
  await c.getByRole("button", { name: "Copy" }).click();
  await expect(c.locator("[data-copy-status]")).toHaveText("Email address copied");
  expect(isCopySafe(await c.innerText(), policy)).toBe(true);
});

test("one copy click is announced in exactly one live region", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#theme-toggle")).toHaveAttribute("data-ready", "true");
  for (const scope of ["#contact", ".hero"]) {
    await page.locator(`${scope} button[data-copy]`).click();
    // Which regions speak, and whether the scoped one is among them, are read in one evaluation: the message clears
    // after 2 s, and on a busy machine two separate reads can straddle that.
    await expect
      .poll(
        () =>
          page.evaluate((sel) => {
            const speaking = [...document.querySelectorAll('[role="status"], [aria-live]')].filter(
              (e) => e.textContent?.trim() === "Email address copied",
            );
            return { count: speaking.length, scoped: speaking.includes(document.querySelector(sel)!) };
          }, `${scope} [data-copy-status]`),
        { message: scope },
      )
      .toEqual({ count: 1, scoped: true });
    await expect(page.locator(`${scope} [data-copy-status]`)).toHaveText("", { timeout: 4000 });
  }
});

test("every copy button is named for what it copies", async ({ page }) => {
  await page.goto("/");
  const buttons = page.locator("button[data-copy]");
  expect(await buttons.count()).toBeGreaterThanOrEqual(2);
  for (const b of await buttons.all()) await expect(b).toHaveAttribute("aria-label", "Copy email address");
});

test("one timer drives each clock", async ({ page }) => {
  // The fake clock runs 30 s of timers and animation frames in one go; reduced motion keeps the hero field to its one
  // still frame, so the run counts clock writes rather than racing the test timeout through 1,800 field frames.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  await expect(page.locator("#contact [data-clock]")).toHaveText(/^\d\d:\d\d$/);
  await page.evaluate(() => {
    const w = window as unknown as { __writes: Record<string, number> };
    w.__writes = {};
    for (const [key, sel] of [["header", ".site-header [data-clock]"], ["contact", "#contact [data-clock]"]]) {
      w.__writes[key] = 0;
      new MutationObserver((records) => (w.__writes[key] += records.length)).observe(document.querySelector(sel)!, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  });
  await page.clock.runFor(30_000);
  expect(await page.evaluate(() => (window as unknown as { __writes: Record<string, number> }).__writes)).toEqual({ header: 1, contact: 1 });
});
