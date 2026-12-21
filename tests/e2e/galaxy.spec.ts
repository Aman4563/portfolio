import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, chromium, type Page } from "@playwright/test";

const galaxy = JSON.parse(readFileSync("public/galaxy.json", "utf8")) as {
  items: { title: string; url: string }[];
};
const titles = new Set(galaxy.items.map((i) => i.title));
const root = (page: Page) => page.locator(".hero-galaxy .galaxy");
const stage = (page: Page) => page.locator(".hero-galaxy .galaxy-stage");
const THREE_CHUNK = /\/_astro\/(galaxy-webgl|three)[^/]*\.js/;

async function ready(page: Page) {
  await expect(page.locator(".hero-galaxy [data-galaxy-ready]")).toHaveCount(1, { timeout: 15_000 });
}

/** Counts requestAnimationFrame calls from the first script on the page. */
const countRaf = () => {
  const w = window as unknown as { __raf: number };
  w.__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    w.__raf += 1;
    return raf(cb);
  };
};
const rafCount = (page: Page) => page.evaluate(() => (window as unknown as { __raf: number }).__raf);

/** Bright pixels in a screenshot of the stage (points on the dark theme), decoded in the page: count and centroid. */
async function painted(page: Page) {
  const png = (await stage(page).screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let [n, sx, sy] = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4)
      if (d[i] + d[i + 1] + d[i + 2] > 200) {
        n++;
        sx += (i / 4) % c.width;
        sy += Math.floor(i / 4 / c.width);
      }
    return { n, x: n ? sx / n : 0, y: n ? sy / n : 0 };
  }, png);
}

/** Moves the pointer onto an empty corner of the stage: enters it without hovering a point. */
async function enterStage(page: Page) {
  const b = (await stage(page).boundingBox())!;
  await page.mouse.move(b.x + 4, b.y + 4);
}

test("a 2D canvas paints first, inside the hero slot", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await expect(page.locator(".hero-galaxy canvas")).toHaveCount(1);
  await expect(page.locator(".hero-galaxy canvas")).toBeVisible();
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
  await expect(page.locator(".hero-galaxy canvas")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("[data-galaxy-slot]")).not.toHaveAttribute("aria-hidden", /.*/);
  await expect(root(page)).toContainText("UMAP to 3D, axes rescaled");
});

test("an untouched load never requests three.js; entering the stage does", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.goto("/");
  await ready(page);
  await page.waitForTimeout(2000);
  expect(requested.filter((u) => THREE_CHUNK.test(u))).toEqual([]);
  await enterStage(page);
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl", { timeout: 15_000 });
  expect(requested.some((u) => THREE_CHUNK.test(u))).toBe(true);
});

test.describe("handover", () => {
  test.use({ reducedMotion: "reduce" });
  test("hovering the stage hands over to WebGL at the same view, with no jump", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const before = await painted(page);
    expect(before.n).toBeGreaterThan(500);
    await enterStage(page);
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl", { timeout: 15_000 });
    await expect(page.locator(".hero-galaxy canvas")).toHaveCount(1);
    const after = await painted(page);
    expect(Math.abs(after.n - before.n) / before.n).toBeLessThan(0.15);
    expect(Math.abs(after.x - before.x)).toBeLessThan(4);
    expect(Math.abs(after.y - before.y)).toBeLessThan(4);
  });
});

test("list view shows every item as keyboard-reachable links", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  const toggle = page.getByRole("button", { name: "List view" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const links = page.locator("[data-galaxy-list] a");
  expect(await links.count()).toBeGreaterThanOrEqual(143);
  await expect(links).toHaveCount(galaxy.items.length);
  for (const g of ["Lumen lectures", "finresearch", "Projects"])
    await expect(page.locator("[data-galaxy-list]")).toContainText(g);
  const first = links.first();
  await expect(first).toBeVisible();
  await expect(first).toHaveAttribute("target", "_blank");
  await expect(first).toHaveAttribute("rel", /noopener/);
  expect(await first.getAttribute("href")).toMatch(/^https:\/\/github\.com\/Aman4563\/[^/]+\/blob\/[0-9a-f]{40}\//);
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  // The list scrolls inside the fixed box: the hero does not grow.
  const box = await page.locator("[data-galaxy-slot]").boundingBox();
  await toggle.click();
  expect(await page.locator("[data-galaxy-slot]").boundingBox()).toEqual(box);
  const text = await page.evaluate(() => document.body.innerText);
  expect(text).not.toMatch(/\b(GPT|ChatGPT|Gemini|Claude|OpenAI|Anthropic|Grok|xAI|Llama|Mistral|Qwen|DeepSeek)\b/i);
});

test("the list is server-rendered and works without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/");
  const links = page.locator(".hero-galaxy [data-galaxy-list] a");
  await expect(links).toHaveCount(galaxy.items.length);
  await expect(links.first()).toBeVisible();
  await expect(page.locator(".hero-galaxy canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "List view" })).toBeHidden();
  await context.close();
});

test("tabs switch the colouring and follow the tablist pattern", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  const list = page.getByRole("tablist", { name: "Colour points" });
  const bySource = list.getByRole("tab", { name: "By source" });
  const byTopic = list.getByRole("tab", { name: "By topic" });
  await expect(bySource).toHaveAttribute("aria-selected", "true");
  await expect(byTopic).toHaveAttribute("aria-selected", "false");
  await byTopic.click();
  await expect(byTopic).toHaveAttribute("aria-selected", "true");
  await expect(root(page)).toHaveAttribute("data-galaxy-color", "topic");
  await page.keyboard.press("ArrowLeft");
  await expect(bySource).toBeFocused();
  await expect(bySource).toHaveAttribute("aria-selected", "true");
  await expect(root(page)).toHaveAttribute("data-galaxy-color", "source");
  const panel = page.getByRole("tabpanel");
  await expect(panel).toHaveAttribute("aria-labelledby", (await bySource.getAttribute("id"))!);
});

test("hover shows a title; click opens the url in a new tab", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", baseURL: test.info().project.use.baseURL });
  await context.route("https://github.com/**", (r) => r.fulfill({ body: "ok" }));
  const page = await context.newPage();
  await page.goto("/");
  await ready(page);
  const b = (await stage(page).boundingBox())!;
  const tip = page.locator(".galaxy-tip");
  let at: { x: number; y: number } | null = null;
  outer: for (let gy = 0.2; gy <= 0.8; gy += 0.025)
    for (let gx = 0.2; gx <= 0.8; gx += 0.025) {
      const pt = { x: b.x + b.width * gx, y: b.y + b.height * gy };
      await page.mouse.move(pt.x, pt.y);
      if (await tip.isVisible()) {
        at = pt;
        break outer;
      }
    }
  expect(at, "no point found under the pointer").not.toBeNull();
  const title = (await tip.locator(".galaxy-tip-title").textContent()) ?? "";
  expect(titles.has(title)).toBe(true);
  const url = galaxy.items.find((i) => i.title === title)!.url;
  const popup = context.waitForEvent("page");
  await page.mouse.click(at!.x, at!.y);
  const opened = await popup;
  await opened.waitForLoadState();
  expect(opened.url()).toBe(url);
  await context.close();
});

test("webgl fallback stays on the 2D canvas and keeps the list view", async () => {
  const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-webgl2"] });
  try {
    const page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
    const requested: string[] = [];
    page.on("request", (r) => requested.push(r.url()));
    await page.goto("/");
    const gl = await page.evaluate(() => {
      const c = document.createElement("canvas");
      return [c.getContext("webgl2"), c.getContext("webgl")].map((x) => x === null);
    });
    expect(gl).toEqual([true, true]);
    await ready(page);
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
    expect((await painted(page)).n).toBeGreaterThan(500);
    await enterStage(page);
    await page.waitForTimeout(1000);
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
    expect(requested.filter((u) => THREE_CHUNK.test(u))).toEqual([]);
    await page.getByRole("button", { name: "List view" }).click();
    expect(await page.locator("[data-galaxy-list] a").count()).toBeGreaterThanOrEqual(143);
  } finally {
    await browser.close();
  }
});

test.describe("motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("reduced motion renders one frame", async ({ page }) => {
    await page.addInitScript(countRaf);
    await page.goto("/");
    await ready(page);
    await page.waitForTimeout(2000);
    expect(await rafCount(page)).toBeLessThanOrEqual(2);
  });

  test("the static frame is painted and survives the list view", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    expect((await painted(page)).n).toBeGreaterThan(500);
    const toggle = page.getByRole("button", { name: "List view" });
    await toggle.click();
    await toggle.click();
    await expect(page.locator(".hero-galaxy canvas")).toBeVisible();
    expect((await painted(page)).n).toBeGreaterThan(500);
  });
});

test("animates without reduced motion and pauses off screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  const start = await rafCount(page);
  await page.waitForTimeout(1000);
  expect((await rafCount(page)) - start).toBeGreaterThan(10);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const box = (await page.locator("[data-galaxy-slot]").boundingBox())!;
  expect(box.y + box.height, "galaxy must be scrolled out of view").toBeLessThan(0);
  await page.waitForTimeout(300);
  const paused = await rafCount(page);
  await page.waitForTimeout(1000);
  expect((await rafCount(page)) - paused).toBeLessThanOrEqual(1);
});

test("the galaxy passes axe in both colourings and in list view", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  const scan = async () => (await new AxeBuilder({ page }).include(".hero-galaxy").analyze()).violations.map((v) => v.id);
  expect(await scan()).toEqual([]);
  await page.getByRole("tab", { name: "By topic" }).click();
  expect(await scan()).toEqual([]);
  await page.getByRole("button", { name: "List view" }).click();
  expect(await scan()).toEqual([]);
});
