import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// Up to 1000 px the top bar is one compact row (logo, clock, menu button) and the section links, Summary, Resume and
// the theme toggle sit in a disclosure panel. From 1001 px it is the full bar, unchanged.
const SECTIONS = ["#runs", "#activity", "#open-source", "#experience", "#contact"];

const button = (page: Page) => page.locator(".site-header .menu-btn");
const panel = (page: Page) => page.locator("#site-menu");
const navLinks = (page: Page) => page.locator("header nav a");

async function open(page: Page) {
  await button(page).click();
  await expect(button(page)).toHaveAttribute("aria-expanded", "true");
}

test.describe("phone (390 px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the bar is one compact row: logo, clock and a menu button", async ({ page }) => {
    await page.goto("/");
    const header = page.locator(".site-header");
    const box = (await header.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(64);
    await expect(page.locator(".site-header .logo")).toBeVisible();
    await expect(page.locator(".site-header .clock-mini")).toBeVisible();
    await expect(page.locator(".site-header .clock-mini [data-clock]")).toHaveText(/^\d{2}:\d{2}$/);
    await expect(page.locator(".site-header .clock-mini")).toHaveAttribute("data-src", "clock");
    const btn = button(page);
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAccessibleName("Menu");
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(btn).toHaveAttribute("aria-controls", "site-menu");
    // Every control in the panel is out of reach until it opens.
    await expect(navLinks(page).first()).toBeHidden();
    await expect(page.locator("#summary-open")).toBeHidden();
    // The logo, clock and button share one row.
    const tops = await Promise.all(
      [".site-header .logo", ".site-header .clock-mini", ".site-header .menu-btn"].map(async (s) => (await page.locator(s).boundingBox())!),
    );
    for (const t of tops) expect(Math.abs(t.y + t.height / 2 - (tops[0].y + tops[0].height / 2))).toBeLessThan(4);
  });

  test("opening moves focus to the first section link; the links are the page's sections", async ({ page }) => {
    await page.goto("/");
    await open(page);
    await expect(panel(page)).toBeVisible();
    await expect(navLinks(page).first()).toBeFocused();
    expect(await navLinks(page).evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(SECTIONS);
    for (const href of SECTIONS) await expect(page.locator(`header nav a[href="${href}"]`)).toBeVisible();
    await expect(page.locator("#summary-open")).toBeVisible();
    await expect(page.locator("header").getByRole("link", { name: "Resume" })).toBeVisible();
    await expect(page.locator("#theme-toggle")).toBeVisible();
  });

  test("Escape closes it and returns focus to the button", async ({ page }) => {
    await page.goto("/");
    await open(page);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");
    await expect(button(page)).toBeFocused();
    await expect(navLinks(page).first()).toBeHidden();
  });

  test("following a link closes it and lands the section below the bar", async ({ page }) => {
    await page.goto("/");
    await open(page);
    await page.locator('header nav a[href="#experience"]').click();
    await expect(page).toHaveURL(/#experience$/);
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");
    await expect(navLinks(page).first()).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const header = document.querySelector(".site-header")!.getBoundingClientRect();
          const top = document.getElementById("experience")!.getBoundingClientRect().top;
          return top - header.bottom;
        }),
      )
      .toBeGreaterThanOrEqual(-0.5);
  });

  test("the keyboard reaches every control in order, and tabbing out closes it", async ({ page }) => {
    await page.goto("/");
    await button(page).focus();
    await page.keyboard.press("Enter");
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
    const order: string[] = [];
    for (let i = 0; i < 8; i++) {
      order.push(await page.evaluate(() => (document.activeElement?.getAttribute("href") ?? document.activeElement?.id) || ""));
      await page.keyboard.press("Tab");
    }
    expect(order).toEqual([...SECTIONS, "summary-open", "/resume/aman-yadav-resume.pdf", "theme-toggle"]);
    // Focus has left the header: the panel closes behind it.
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");
    // Space toggles it too.
    await button(page).focus();
    await page.keyboard.press("Space");
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Shift+Tab");
    await expect(button(page)).toBeFocused();
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("a click outside closes it; the button toggles it", async ({ page }) => {
    await page.goto("/");
    await open(page);
    await page.mouse.click(200, 780);
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");
    await open(page);
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("Summary opens its dialog from the panel, and closing it returns focus there", async ({ page }) => {
    await page.goto("/");
    await open(page);
    await page.locator("#summary-open").click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("#summary-open")).toBeFocused();
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("the theme toggle works from the panel and keeps it open", async ({ page }) => {
    await page.goto("/");
    await open(page);
    await page.locator("#theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("no horizontal scroll with the panel open", async ({ page }) => {
    await page.goto("/");
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`axe finds no violations, closed and open (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const scan = async () =>
        (await new AxeBuilder({ page }).include(".site-header").analyze()).violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        );
      expect(await scan()).toEqual([]);
      await open(page);
      expect(await scan()).toEqual([]);
    });
  }

  test("under reduced motion the panel opens and closes at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await open(page);
    await expect(navLinks(page).first()).toBeVisible();
    expect(await panel(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    await page.keyboard.press("Escape");
    await expect(navLinks(page).first()).toBeHidden();
  });

  test("without JavaScript the links and actions stay on the page", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.locator(".site-header .menu-btn")).toBeHidden();
    for (const href of SECTIONS) await expect(page.locator(`header nav a[href="${href}"]`)).toBeAttached();
    await expect(page.locator('header nav a[href="#runs"]')).toBeVisible();
    await expect(page.locator("header").getByRole("link", { name: "Resume" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await ctx.close();
  });
});

test.describe("tablet (768 px)", () => {
  test.use({ viewport: { width: 768, height: 1024 } });
  test("also uses the compact bar", async ({ page }) => {
    await page.goto("/");
    await expect(button(page)).toBeVisible();
    expect((await page.locator(".site-header").boundingBox())!.height).toBeLessThanOrEqual(64);
    await open(page);
    await expect(navLinks(page).first()).toBeFocused();
  });
});

test("crossing to 1001 px resets the panel and shows the full bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await open(page);
  await page.setViewportSize({ width: 1001, height: 844 });
  await expect(button(page)).toBeHidden();
  await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  for (const href of SECTIONS) await expect(page.locator(`header nav a[href="${href}"]`)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(navLinks(page).first()).toBeHidden();
});

for (const width of [1001, 1280, 1440]) {
  test(`from 1001 px the bar is the full one, with no menu button (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(button(page)).toBeHidden();
    await expect(page.locator(".site-header .clock-mini")).toBeHidden();
    for (const href of SECTIONS) await expect(page.locator(`header nav a[href="${href}"]`)).toBeVisible();
    await expect(page.locator("#summary-open")).toBeVisible();
    await expect(page.locator(".bar-actions .clock")).toBeVisible();
    expect(Math.round((await page.locator(".site-header").boundingBox())!.height)).toBe(65);
  });
}
