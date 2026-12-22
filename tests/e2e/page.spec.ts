import { arrive, data, expect, open, overflow, test, walk } from "./site.ts";

for (const width of [320, 390, 768, 1024, 1440, 1920])
  test(`nothing is wider than the screen at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await walk(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

for (const width of [390, 1440])
  test(`every year's total is the sum of its table, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    for (const key of Object.keys(data.act)) {
      await page.locator(`[data-k="${key}"]`).click();
      await expect(page.locator(".yr .tot b")).toHaveText(data.act[key].total.toLocaleString("en-US"));
      const months = await page.locator(".vh td").allTextContents();
      expect(months.reduce((a, n) => a + Number(n), 0), key).toBe(data.act[key].total);
      for (const by of ["day", "week"]) {
        await page.locator(`[data-b="${by}"]`).click();
        await expect(page.locator("[data-note]")).toContainText(`One block per ${by}`);
      }
    }
  });

test("the chart reads out its blocks with the arrow keys", async ({ page }) => {
  await open(page);
  const chart = page.locator(".city canvas");
  await chart.focus();
  const seen = new Set<string>();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("ArrowRight");
    seen.add(await page.locator(".tip").innerText());
  }
  expect(seen.size).toBeGreaterThan(2);
});

for (const width of [390, 1440])
  test(`all skills stay in every view and 30 open a proof, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expect(page.locator(".wd")).toHaveCount(89);
    const proved = page.locator(".wd:is(button)");
    await expect(proved).toHaveCount(30);
    for (const word of await proved.all()) {
      await word.click();
      await expect(page.locator(".wg .pf h3")).toHaveText((await word.innerText()).trim());
      expect(await page.locator(".wg .pf dd").count()).toBeGreaterThan(0);
    }
    for (const view of await page.locator("#skills [data-m]").all()) {
      await view.click();
      await expect(page.locator(".wd")).toHaveCount(89);
    }
  });

test("pictures move only while they are on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  const running = page.locator(".bt.run");
  await page.locator(".bento").scrollIntoViewIfNeeded();
  await expect.poll(() => running.count()).toBeGreaterThan(0);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect(running).toHaveCount(0);
});

test("Back to top travels, and focus arrives with it", async ({ page }) => {
  await open(page, "");
  await page.locator("footer").scrollIntoViewIfNeeded();
  await page.locator(".totop").click();
  const steps: number[] = [];
  await expect
    .poll(async () => {
      const y = await page.evaluate(() => scrollY);
      steps.push(y);
      return y;
    }, { intervals: [120], timeout: 10_000 })
    .toBe(0);
  expect(new Set(steps).size).toBeGreaterThan(2);
  await expect(page.locator("header .me")).toBeFocused();
});

test("the time bar opens the role", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  await page.locator(".spn .s").click();
  await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector("#r-swe")!.getBoundingClientRect().top - 96)), { timeout: 8000 }).toBeLessThan(5);
});

test("the menu marks the section being read", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "?still");
  await page.locator('header a[href="#skills"]').click();
  await expect(page.locator('header a[aria-current="true"]')).toHaveAttribute("href", "#skills");
});

test("the email is copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.locator("#copy").click();
  await expect(page.locator("#copy")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("amanyadavmhow2@gmail.com");
});

test("the three opening scenes answer to their buttons", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.locator("#scene canvas")).toBeVisible();
  const said = new Set<string>();
  for (const b of await page.locator(".jobs button").all()) {
    await b.click();
    await expect(b).toHaveAttribute("aria-pressed", "true");
    said.add(await page.locator(".read").innerText());
  }
  expect(said.size).toBe(3);
});

test("the page stands without WebGL", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : get.call(this, kind, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await open(page);
  await expect(page.locator("#hero")).toHaveClass(/no3d/);
  await expect(page.locator(".read")).toBeHidden(); // no figures without the picture they describe
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".wd")).toHaveCount(89); // and everything after it still runs
});

test("with reduced motion nothing runs and no recording plays", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.route(/githubusercontent|api\.github/, (r) => r.abort());
  await open(page, "");
  await walk(page);
  const moving = await page.evaluate(() => [
    ...[...document.querySelectorAll(".run")].map((e) => String(e.className)),
    ...document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).getTiming().iterations === Infinity).map((a) => (a as CSSAnimation).animationName),
    ...[...document.querySelectorAll("video")].filter((v) => !v.paused).map((v) => v.currentSrc),
  ]);
  expect(moving).toEqual([]);
  await context.close();
});

test("recordings play only while they are seen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  const paused = () => page.locator("#p-fin video").evaluate((v: HTMLVideoElement) => v.paused);
  expect(await paused()).toBe(true);
  await page.locator("#p-fin").scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(false);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(true);
});

for (const width of [390, 768, 1440, 1920])
  test(`a playing recording covers its still picture exactly, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    for (const id of ["fin", "lum"]) {
      await arrive(page, id);
      const video = page.locator(`#p-${id} video`);
      await video.scrollIntoViewIfNeeded();
      await expect(video, id).toHaveClass(/on/);
      expect(await video.evaluate((v: HTMLVideoElement) => v.paused), id).toBe(false);
      const off = await video.evaluate((v) => {
        const a = v.getBoundingClientRect();
        const b = v.parentElement!.querySelector("img")!.getBoundingClientRect();
        return Math.max(...(["left", "top", "width", "height"] as const).map((k) => Math.abs(a[k] - b[k])));
      });
      expect(off, `${id}: px between the recording's box and the picture's`).toBeLessThanOrEqual(1);
    }
  });

test("reads in full without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto("/");
  for (const text of ["finresearch", "Coding-agent tester", "RBI rule finder", "Lumen AI Notes", "Multi-modal chatbot", "How I test AI systems", "Medi-Caps University", "datasketch"])
    await expect(page.getByText(text).first(), text).toBeVisible();
  await expect(page.locator(".wd")).toHaveCount(89);
  await expect(page.getByText("Fetching, parsing and the rule graph").first()).toBeVisible();
  await expect(page.locator("#since li:visible")).toHaveCount(await page.locator("#since li").count());
  await expect(page.locator(".js:visible")).toHaveCount(0);
  await expect(page.locator("header")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await context.close();
});

test("nothing jumps while the page is read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    (window as any).shift = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await open(page, "");
  await walk(page);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).shift)).toBeLessThan(0.05);
});

test("an unknown address gets the 404 page", async ({ page }) => {
  const r = await page.goto("/404.html");
  expect(r?.ok()).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page does not exist");
  await page.getByRole("link", { name: "Go to the portfolio" }).click();
  await expect(page).toHaveURL("/");
});

test("the opening figures count up to exactly what the resume says", async ({ page }) => {
  await open(page, "");
  await page.locator("#results").scrollIntoViewIfNeeded();
  await walk(page);
  await expect.poll(() => page.locator("#results .nm").allInnerTexts(), { timeout: 8000 }).toEqual(["98%", "50%+", "30%", "$100K+"]);
});
