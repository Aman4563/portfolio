import { test, expect } from "@playwright/test";

test.describe("clock", () => {
  test.describe("Los Angeles visitor", () => {
    test.use({ timezoneId: "America/Los_Angeles" });
    test("winter gap reads 13h30m ahead", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-12-21T09:00:00Z"));
      await page.goto("/");
      await expect(page.locator("[data-clock-gap]").first()).toHaveText("13h30m ahead of you");
    });
    test("summer (DST) gap reads 12h30m ahead", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-07-15T09:00:00Z"));
      await page.goto("/");
      await expect(page.locator("[data-clock-gap]").first()).toHaveText("12h30m ahead of you");
    });
  });
  test.describe("Kolkata visitor", () => {
    test.use({ timezoneId: "Asia/Kolkata" });
    test("gap reads same time", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("[data-clock-gap]").first()).toHaveText("same time as you");
    });
  });
  test("clock shows HH:mm and carries provenance", async ({ page }) => {
    await page.goto("/");
    const clock = page.locator("[data-clock]").first();
    await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
    await expect(clock.locator("xpath=ancestor-or-self::*[@data-src][1]")).toHaveAttribute("data-src", "clock");
  });
});

test("nav links point at in-page ids; those present resolve", async ({ page }) => {
  await page.goto("/");
  const hrefs = await page.locator("header nav a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs).toEqual(["#runs", "#activity", "#open-source", "#experience", "#contact"]);
  // Later tasks add the sections; only ids present on the page are asserted here.
  for (const href of hrefs) {
    const id = (href ?? "").slice(1);
    if ((await page.locator(`[id="${id}"]`).count()) > 0) {
      await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
    }
  }
});

test("top bar actions", async ({ page }) => {
  await page.goto("/");
  const summary = page.locator("#summary-open");
  await expect(summary).toHaveAttribute("aria-haspopup", "dialog");
  const resume = page.locator("header").getByRole("link", { name: "Resume" });
  await expect(resume).toHaveAttribute("href", "/resume/aman-yadav-resume.pdf");
  await expect(resume).toHaveAttribute("target", "_blank");
});

test("footer", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer).toContainText("Data refreshed");
  await expect(footer.locator("[data-src=github]")).toContainText(/\d{1,2} [A-Z][a-z]{2} \d{4}/);
  await expect(footer.getByRole("link", { name: "Source code" })).toHaveAttribute(
    "href",
    "https://github.com/Aman4563/portfolio",
  );
  await expect(footer).toContainText("Curriculum content from Lumen AI Notes, CC BY 4.0");
  const unmarked = await footer.evaluate((root) => {
    const bad: string[] = [];
    for (const el of root.querySelectorAll("*")) {
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join("");
      if (/\d/.test(own) && !el.closest("[data-src]")) bad.push(el.outerHTML.slice(0, 80));
    }
    return bad;
  });
  expect(unmarked).toEqual([]);
});

test("no horizontal scroll at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(over).toBe(false);
});

test.describe("header glass", () => {
  test("the blur survives the build", async ({ page }) => {
    await page.goto("/");
    expect(await page.locator(".site-header").evaluate((el) => getComputedStyle(el).backdropFilter)).not.toBe("none");
  });

  test("is opaque when the visitor asks for less transparency", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
    const bg = await page.locator(".site-header").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toMatch(/^rgb\(/); // no alpha channel
  });
});

for (const width of [540, 560, 600, 901, 930, 960, 1001, 1024, 1100, 1120, 1140]) {
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-clock-gap]").first()).not.toBeEmpty();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
