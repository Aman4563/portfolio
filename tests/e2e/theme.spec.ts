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
