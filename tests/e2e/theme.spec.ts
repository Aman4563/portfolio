import { test, expect } from "@playwright/test";

test.describe("theme", () => {
  test("defaults to dark", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("toggle persists", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#theme-toggle")).toHaveAttribute("data-ready", "true");
    await page.locator('button[aria-label="Switch to light theme"]').click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator('button[aria-label="Switch to dark theme"]')).toBeVisible();
  });

  test("the browser theme colour follows the theme", async ({ page }) => {
    const color = () => page.locator('meta[name="theme-color"]').evaluateAll((ms) => ms.map((m) => m.getAttribute("content")));
    await page.goto("/");
    expect(await color()).toEqual(["#0a0b0d"]);
    await expect(page.locator("#theme-toggle")).toHaveAttribute("data-ready", "true");
    await page.locator("#theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect.poll(color).toEqual(["#f7f8fa"]);
    await page.reload();
    expect(await color()).toEqual(["#f7f8fa"]);
    await expect(page.locator("#theme-toggle")).toHaveAttribute("data-ready", "true");
    await page.locator("#theme-toggle").click();
    await expect.poll(color).toEqual(["#0a0b0d"]);
  });

  test("no flash", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("theme", "light");
      document.addEventListener("DOMContentLoaded", () => {
        (window as unknown as { __themeAtDcl: string | null }).__themeAtDcl =
          document.documentElement.getAttribute("data-theme");
      });
    });
    await page.goto("/");
    const atDcl = await page.evaluate(
      () => (window as unknown as { __themeAtDcl: string | null }).__themeAtDcl,
    );
    expect(atDcl).toBe("light");
    // The label is already right on first paint, before the module script runs.
    await expect(page.locator("#theme-toggle")).toHaveAttribute("aria-label", "Switch to dark theme");
  });
});
