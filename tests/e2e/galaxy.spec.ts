import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, chromium, type Page } from "@playwright/test";

const galaxy = JSON.parse(readFileSync("public/galaxy.json", "utf8")) as {
  items: { title: string; url: string }[];
};
const titles = new Set(galaxy.items.map((i) => i.title));
const root = (page: Page) => page.locator(".kmap-galaxy .galaxy");
const stage = (page: Page) => page.locator(".kmap-galaxy .galaxy-stage");
const THREE_CHUNK = /\/_astro\/(galaxy-webgl|three)[^/]*\.js/;
// The entry chunk that wires the controls and paints the canvas (case-sensitive: never matches galaxy-webgl).
const GALAXY_CHUNK = /\/_astro\/Galaxy\.astro_[^/]*\.js$/;
const threeRequests = (urls: string[]) => urls.filter((u) => THREE_CHUNK.test(u));

async function ready(page: Page) {
  await expect(page.locator(".kmap-galaxy [data-galaxy-ready]")).toHaveCount(1, { timeout: 15_000 });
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

/** Scrolls the galaxy (the Knowledge map block, below Runs) into view and settles. */
async function toGalaxy(page: Page) {
  await page.locator("[data-galaxy-slot]").scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Moves the pointer onto an empty corner of the stage: enters it without hovering a point. */
async function enterStage(page: Page) {
  await toGalaxy(page);
  const b = (await stage(page).boundingBox())!;
  await page.mouse.move(b.x + 4, b.y + 4, { steps: 2 });
}

test("a 2D canvas paints first, inside the Knowledge map slot below Runs", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await expect(page.locator(".kmap-galaxy canvas")).toHaveCount(1);
  await expect(page.locator(".kmap-galaxy canvas")).toBeVisible();
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
  await expect(page.locator(".kmap-galaxy canvas")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("[data-galaxy-slot]")).not.toHaveAttribute("aria-hidden", /.*/);
  await expect(root(page)).toContainText("UMAP to 3D, axes rescaled");
  // Moved out of the hero, after the Runs section.
  await expect(page.locator(".hero [data-galaxy]")).toHaveCount(0);
  expect(await page.evaluate(() => {
    const runs = document.getElementById("runs")!;
    const slot = document.querySelector("[data-galaxy-slot]")!;
    return !!(runs.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING) && !runs.contains(slot);
  })).toBe(true);
});

test("scrolling the whole page under a parked pointer never requests three.js", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.goto("/");
  await ready(page);
  // The pointer rests mid-window, in the galaxy's column, while the wheel scrolls the page underneath it.
  const col = (await stage(page).boundingBox())!;
  const at = { x: Math.round(col.x + col.width / 2), y: 400 };
  await page.mouse.move(at.x, at.y);
  const onStage = () => page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".galaxy-stage"), at);
  // Down until the stage itself is under the resting pointer; it stays there a while (the browser re-hit-tests after
  // a scroll and sends pointerenter and a zero-movement pointermove).
  for (let i = 0; i < 80 && !(await onStage()); i++) {
    await page.mouse.wheel(0, 150);
    await page.waitForTimeout(40);
  }
  expect(await onStage(), "the stage must pass under the pointer").toBe(true);
  await page.waitForTimeout(600);
  // Then on past it to the end of the page.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(1500);
  expect(threeRequests(requested)).toEqual([]);
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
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
    await expect(page.locator(".kmap-galaxy canvas")).toHaveCount(1);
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
  // The list scrolls inside the fixed box: the Knowledge map block does not grow.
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
  const links = page.locator(".kmap-galaxy [data-galaxy-list] a");
  await expect(links).toHaveCount(galaxy.items.length);
  await expect(links.first()).toBeVisible();
  await expect(page.locator(".kmap-galaxy canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "List view" })).toBeHidden();
  // With no working tabs there is no tab panel: a plain, unfocusable container.
  const panel = page.locator(".kmap-galaxy .galaxy-panel");
  for (const a of ["role", "aria-labelledby", "tabindex"]) await expect(panel).not.toHaveAttribute(a, /.*/);
  await context.close();

  // axe runs script in the page, which a JavaScript-disabled page refuses ("Frame cannot run scripts"). So scan the
  // same server HTML with every <script> removed: the site has no <noscript> and no scripting media queries, so it
  // renders exactly as with JavaScript off, and axe can still inject itself.
  const scanning = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const bare = await scanning.newPage();
  await bare.route(
    (u) => u.pathname === "/",
    async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "") });
    },
  );
  await bare.goto("/");
  await expect(root(bare)).toHaveAttribute("data-nojs", "");
  await expect(bare.locator(".kmap-galaxy [data-galaxy-list] a").first()).toBeVisible();
  await expect(bare.locator(".kmap-galaxy .galaxy-bar")).toBeHidden(); // the stylesheet applies
  for (const a of ["role", "aria-labelledby", "tabindex"]) await expect(bare.locator(".kmap-galaxy .galaxy-panel")).not.toHaveAttribute(a, /.*/);
  const axe = await new AxeBuilder({ page: bare }).include(".kmap-galaxy").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await scanning.close();
});

test("controls stay hidden until the script wires them, with no layout shift", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(GALAXY_CHUNK, async (r) => {
    await held;
    await r.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  // The inline script has run: JavaScript is on, the list is hidden, the chunk is still on its way.
  await page.waitForFunction(() => (document.querySelector(".kmap-galaxy .galaxy-list") as HTMLElement | null)?.hidden === true);
  await expect(root(page)).not.toHaveAttribute("data-nojs", /.*/);
  const bar = page.locator(".kmap-galaxy .galaxy-bar");
  // The panel's place inside the galaxy box, so a font swap elsewhere on the page cannot move it.
  const panelBox = () =>
    page.locator(".kmap-galaxy .galaxy").evaluate((g) => {
      const [a, b] = [g.getBoundingClientRect(), g.querySelector(".galaxy-panel")!.getBoundingClientRect()];
      return { top: b.top - a.top, left: b.left - a.left, width: b.width, height: b.height };
    });
  await expect(bar).toBeHidden();
  await expect(bar).toHaveCSS("visibility", "hidden");
  await expect(page.locator("[data-galaxy]").getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "List view" })).toHaveCount(0);
  const before = await panelBox();
  release();
  await expect(root(page)).toHaveAttribute("data-galaxy-wired", "");
  await expect(bar).toBeVisible();
  await expect(page.locator("[data-galaxy]").getByRole("tab")).toHaveCount(2);
  expect(await panelBox()).toEqual(before);
});

test("if the galaxy script never loads, the list is back and the controls stay hidden", async ({ page }) => {
  let blocked = 0;
  await page.route(GALAXY_CHUNK, (r) => {
    blocked++;
    return r.abort();
  });
  await page.goto("/"); // resolves on load, after the failed module script
  expect(blocked).toBeGreaterThan(0);
  await expect(root(page)).toHaveAttribute("data-nojs", "");
  await expect(root(page)).not.toHaveAttribute("data-galaxy-wired", /.*/);
  const links = page.locator(".kmap-galaxy [data-galaxy-list] a");
  await expect(links).toHaveCount(galaxy.items.length);
  await expect(links.first()).toBeVisible();
  await expect(page.locator(".kmap-galaxy .galaxy-bar")).toBeHidden();
  await expect(page.locator(".kmap-galaxy canvas")).toHaveCount(0);
  await expect(page.locator(".kmap-galaxy .galaxy-panel")).not.toHaveAttribute("role", /.*/);
  const axe = await new AxeBuilder({ page }).include(".kmap-galaxy").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("keyboard use of the controls and the list never requests three.js; focusing the stage panel does", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.goto("/");
  await ready(page);
  await page.getByRole("tab", { name: "By source" }).focus();
  await page.keyboard.press("ArrowRight");
  const toggle = page.getByRole("button", { name: "List view" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-galaxy-list] a").first()).toBeFocused();
  await page.keyboard.press("Tab");
  await page.waitForTimeout(1500);
  expect(threeRequests(requested)).toEqual([]);
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await page.locator("[data-galaxy]").getByRole("tabpanel").focus();
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl", { timeout: 15_000 });
  expect(threeRequests(requested).length).toBeGreaterThan(0);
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
  const panel = page.locator("[data-galaxy]").getByRole("tabpanel");
  await expect(panel).toHaveAttribute("aria-labelledby", (await bySource.getAttribute("id"))!);
});

test("hover shows a title; click opens the url in a new tab", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", baseURL: test.info().project.use.baseURL });
  await context.route("https://github.com/**", (r) => r.fulfill({ body: "ok" }));
  const page = await context.newPage();
  await page.goto("/");
  await ready(page);
  // Hand over first, so the hover and the click below go through the WebGL renderer's Raycaster.
  await enterStage(page);
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl", { timeout: 15_000 });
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
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl");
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

  test("the static 2D frame is painted and survives the list view", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
    expect((await painted(page)).n).toBeGreaterThan(500);
    const toggle = page.getByRole("button", { name: "List view" });
    await toggle.click();
    await expect(page.locator(".kmap-galaxy canvas")).toBeHidden();
    await toggle.click();
    await expect(page.locator(".kmap-galaxy canvas")).toBeVisible();
    // Still the 2D renderer: clicking the toggle must not have handed over to WebGL.
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "2d");
    expect((await painted(page)).n).toBeGreaterThan(500);
  });

  test("the static WebGL frame survives the list view", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    await enterStage(page);
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl", { timeout: 15_000 });
    expect((await painted(page)).n).toBeGreaterThan(500);
    const toggle = page.getByRole("button", { name: "List view" });
    await toggle.click();
    await expect(page.locator(".kmap-galaxy canvas")).toBeHidden();
    await toggle.click();
    await expect(page.locator(".kmap-galaxy canvas")).toBeVisible();
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl");
    expect((await painted(page)).n).toBeGreaterThan(500);
  });
});

test("animates without reduced motion and pauses off screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  // Measure the galaxy on its own: the page-wide motion layer has started (its start-up asks for a frame of its own;
  // it now starts after the hero graph's first seconds, src/layouts/Base.astro) and the hero graph, which has its
  // own loop, is scrolled away and paused.
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on", { timeout: 20_000 });
  await toGalaxy(page);
  expect(await page.locator(".hero [data-graph]").evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(0);
  // A busy main thread can starve the first frames, so wait for the loop rather than time it once (as below).
  await expect.poll(() => framesIn(page, 1000), { timeout: 10_000 }).toBeGreaterThan(10);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const box = (await page.locator("[data-galaxy-slot]").boundingBox())!;
  expect(box.y + box.height, "galaxy must be scrolled out of view").toBeLessThan(0);
  await page.waitForTimeout(300);
  const paused = await rafCount(page);
  await page.waitForTimeout(1000);
  expect((await rafCount(page)) - paused).toBeLessThanOrEqual(1);
});

// Frames requested in the next `ms` (the loop requests one per frame while it runs).
async function framesIn(page: Page, ms: number) {
  const start = await rafCount(page);
  await page.waitForTimeout(ms);
  return (await rafCount(page)) - start;
}

test("turning on reduced motion mid-session stops the rotation, and turning it off resumes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  await toGalaxy(page);
  // The first frames can wait on a busy main thread (hydration), so wait for the loop rather than time it once.
  await expect.poll(() => framesIn(page, 500), { timeout: 10_000 }).toBeGreaterThan(5);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => framesIn(page, 500), { timeout: 10_000 }).toBeGreaterThan(5);
});

test("the galaxy passes axe in both colourings and in list view", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await toGalaxy(page);
  const scan = async () => (await new AxeBuilder({ page }).include(".kmap-galaxy").analyze()).violations.map((v) => v.id);
  expect(await scan()).toEqual([]);
  await page.getByRole("tab", { name: "By topic" }).click();
  expect(await scan()).toEqual([]);
  await page.getByRole("button", { name: "List view" }).click();
  expect(await scan()).toEqual([]);
});
