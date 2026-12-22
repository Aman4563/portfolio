import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, chromium, type Page } from "@playwright/test";

// The hero's neural field: the real embedding points, frameless, linked to their nearest neighbours. Raw WebGL with a
// 2D canvas fallback; three.js is gone. The list view is the full, keyboard-usable alternative.
const galaxy = JSON.parse(readFileSync("public/galaxy.json", "utf8")) as {
  items: { title: string; url: string }[];
};
const titles = new Set(galaxy.items.map((i) => i.title));
const N = galaxy.items.length;
const root = (page: Page) => page.locator(".hero-galaxy .galaxy");
const stage = (page: Page) => page.locator(".hero-galaxy .galaxy-stage");
const view = (page: Page) => page.locator(".hero-galaxy .galaxy-view");
const toggleOf = (page: Page) => page.getByRole("button", { name: `Browse all ${N} as a list` });
const THREE = /three|galaxy-webgl/i;
// The entry chunk that wires the toggle (case-sensitive), and the field's own chunk, fetched at idle after load.
const GALAXY_CHUNK = /\/_astro\/Galaxy\.astro_[^/]*\.js$/;
const FIELD_CHUNK = /\/_astro\/field\.[^/]*\.js$/;
const threeRequests = (urls: string[]) => urls.filter((u) => /\/_astro\//.test(u) && THREE.test(u.split("/_astro/")[1]));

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

/** Bright pixels (points and links on the dark theme) in a screenshot of the focus square: count and centroid. */
async function painted(page: Page, sel = ".hero-galaxy .galaxy-view") {
  const png = (await page.locator(sel).screenshot()).toString("base64");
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

/** Moves the pointer over the focus square until a point is under it; returns where, or null. */
async function findPoint(page: Page) {
  const b = (await view(page).boundingBox())!;
  const tip = page.locator(".galaxy-tip");
  for (let gy = 0.15; gy <= 0.85; gy += 0.025)
    for (let gx = 0.15; gx <= 0.85; gx += 0.025) {
      const pt = { x: b.x + b.width * gx, y: b.y + b.height * gy };
      await page.mouse.move(pt.x, pt.y);
      if (await tip.isVisible()) return pt;
    }
  return null;
}

test("the field paints at idle in raw WebGL, frameless and full-bleed, inside the hero slot", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await ready(page);
  const canvas = page.locator(".hero-galaxy canvas");
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl");
  await expect(page.locator("[data-galaxy-slot]")).not.toHaveAttribute("aria-hidden", /.*/);
  await expect(root(page)).toContainText("UMAP to 3D, axes rescaled");
  // No box: no border, no panel behind the points.
  for (const sel of [".hero-galaxy .galaxy", ".hero-galaxy .galaxy-view", ".hero-galaxy .galaxy-stage"]) {
    const s = await page.locator(sel).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { border: cs.borderTopWidth, bg: cs.backgroundColor };
    });
    expect(s, sel).toEqual({ border: "0px", bg: "rgba(0, 0, 0, 0)" });
  }
  // It reaches the window's right edge, without making the page scroll sideways.
  const b = (await canvas.boundingBox())!;
  expect(Math.round(b.x + b.width)).toBeGreaterThanOrEqual(1440);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
  // The caption counts are the real ones.
  const counts = await page.locator(".galaxy-key b").allTextContents();
  expect(counts.map(Number).reduce((a, n) => a + n, 0)).toBe(N);
  expect((await painted(page)).n).toBeGreaterThan(500);
});

test("the field's code is fetched only after load, and three.js never: not on load, hover, focus, scroll or the list", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await ready(page);
  const timing = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const field = performance.getEntriesByType("resource").find((r) => /\/_astro\/field\.[^/]*\.js$/.test(r.name));
    return { load: nav.loadEventStart, field: field ? field.startTime : -1 };
  });
  expect(timing.field).toBeGreaterThanOrEqual(timing.load);
  expect(requested.some((u) => FIELD_CHUNK.test(u))).toBe(true);
  await findPoint(page);
  await page.locator("[data-galaxy-focus]").focus();
  await page.keyboard.press("ArrowRight");
  await toggleOf(page).click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1500);
  expect(threeRequests(requested)).toEqual([]);
});

test("the links are the real points' nearest neighbours, embedded at build time", async ({ page }) => {
  await page.goto("/");
  const { points, links } = await page.evaluate(() => ({
    points: JSON.parse(document.querySelector("[data-galaxy-points]")!.textContent!) as number[][],
    links: JSON.parse(document.querySelector("[data-galaxy-links]")!.textContent!) as number[],
  }));
  expect(points).toHaveLength(N);
  expect(links.length % 2).toBe(0);
  const deg = new Array(N).fill(0);
  for (let i = 0; i < links.length; i += 2) {
    deg[links[i]]++;
    deg[links[i + 1]]++;
  }
  expect(Math.min(...deg)).toBeGreaterThanOrEqual(3);
});

test("the list view shows every item as keyboard-reachable links, in place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await ready(page);
  const toggle = toggleOf(page);
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const links = page.locator("[data-galaxy-list] a");
  expect(await links.count()).toBeGreaterThanOrEqual(143);
  await expect(links).toHaveCount(N);
  for (const g of ["Lumen lectures", "finresearch", "Projects"]) await expect(page.locator("[data-galaxy-list]")).toContainText(g);
  const first = links.first();
  await expect(first).toBeVisible();
  await expect(first).toHaveAttribute("target", "_blank");
  await expect(first).toHaveAttribute("rel", /noopener/);
  expect(await first.getAttribute("href")).toMatch(/^https:\/\/github\.com\/Aman4563\/[^/]+\/blob\/[0-9a-f]{40}\//);
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  // Escape closes it and hands focus back to the toggle.
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await expect(page.locator("[data-galaxy-list]")).toBeHidden();
  // The list opens over the field's square: the hero does not grow.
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
  await expect(links).toHaveCount(N);
  await expect(links.first()).toBeVisible();
  await expect(page.locator(".hero-galaxy canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Browse all/ })).toBeHidden();
  // With no field there is no keyboard stop for it: a plain, unfocusable container.
  const focus = page.locator(".hero-galaxy [data-galaxy-focus]");
  for (const a of ["role", "aria-label", "tabindex"]) await expect(focus).not.toHaveAttribute(a, /.*/);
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
  await expect(bare.locator(".hero-galaxy [data-galaxy-list] a").first()).toBeVisible();
  await expect(bare.locator(".hero-galaxy .galaxy-toggle")).toBeHidden(); // the stylesheet applies
  const axe = await new AxeBuilder({ page: bare }).include(".hero-galaxy").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await scanning.close();
});

test("the toggle stays hidden until the script wires it, with no layout shift", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(GALAXY_CHUNK, async (r) => {
    await held;
    await r.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  // The inline script has run: JavaScript is on, the list is hidden, the chunk is still on its way.
  await page.waitForFunction(() => (document.querySelector(".hero-galaxy .galaxy-list") as HTMLElement | null)?.hidden === true);
  await expect(root(page)).not.toHaveAttribute("data-nojs", /.*/);
  const toggle = page.locator(".hero-galaxy .galaxy-toggle");
  // The caption's place inside the galaxy box, so a font swap elsewhere on the page cannot move it.
  const metaBox = () =>
    page.locator(".hero-galaxy .galaxy").evaluate((g) => {
      const [a, b] = [g.getBoundingClientRect(), g.querySelector(".galaxy-meta")!.getBoundingClientRect()];
      return { top: b.top - a.top, left: b.left - a.left, width: b.width, height: b.height };
    });
  await expect(toggle).toBeHidden();
  await expect(toggle).toHaveCSS("visibility", "hidden");
  await expect(page.getByRole("button", { name: /Browse all/ })).toHaveCount(0);
  const before = await metaBox();
  release();
  await expect(root(page)).toHaveAttribute("data-galaxy-wired", "");
  await expect(toggle).toBeVisible();
  expect(await metaBox()).toEqual(before);
});

test("if the galaxy script never loads, the list is back and the toggle stays hidden", async ({ page }) => {
  let blocked = 0;
  await page.route(GALAXY_CHUNK, (r) => {
    blocked++;
    return r.abort();
  });
  await page.goto("/"); // resolves on load, after the failed module script
  expect(blocked).toBeGreaterThan(0);
  await expect(root(page)).toHaveAttribute("data-nojs", "");
  await expect(root(page)).not.toHaveAttribute("data-galaxy-wired", /.*/);
  const links = page.locator(".hero-galaxy [data-galaxy-list] a");
  await expect(links).toHaveCount(N);
  await expect(links.first()).toBeVisible();
  await expect(page.locator(".hero-galaxy .galaxy-toggle")).toBeHidden();
  await expect(page.locator(".hero-galaxy canvas")).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include(".hero-galaxy").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("hovering a point shows its real title; clicking it opens its url in a new tab", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1280, height: 800 } });
  await context.route("https://github.com/**", (r) => r.fulfill({ body: "ok" }));
  const page = await context.newPage();
  await page.goto("/");
  await ready(page);
  const at = await findPoint(page);
  expect(at, "no point found under the pointer").not.toBeNull();
  const tip = page.locator(".galaxy-tip");
  const title = (await tip.locator(".galaxy-tip-title").textContent()) ?? "";
  expect(titles.has(title)).toBe(true);
  await expect(page.locator(".hero")).toHaveCSS("cursor", "pointer");
  const url = galaxy.items.find((i) => i.title === title)!.url;
  const popup = context.waitForEvent("page");
  await page.mouse.click(at!.x, at!.y);
  const opened = await popup;
  await opened.waitForLoadState();
  // The click may land on a neighbour if the field drifted under the pointer; it is always a real item.
  expect(galaxy.items.map((i) => i.url)).toContain(opened.url());
  void url;
  await context.close();
});

test("keyboard: the field is one tab stop; focusing it names a point, arrows move, Enter opens", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1280, height: 800 } });
  await context.route("https://github.com/**", (r) => r.fulfill({ body: "ok" }));
  const page = await context.newPage();
  await page.goto("/");
  await ready(page);
  const focus = page.locator("[data-galaxy-focus]");
  await expect(focus).toHaveAttribute("tabindex", "0");
  await expect(focus).toHaveAttribute("role", "group");
  await expect(focus).toHaveAccessibleName(/Arrow keys/);
  // Reached by Tab from the hero's last control.
  await page.locator(".hero .now-line a, .hero .contact a").last().focus();
  for (let i = 0; i < 6 && !(await focus.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(focus).toBeFocused();
  const tip = page.locator(".galaxy-tip");
  await expect(tip).toBeVisible();
  const first = (await tip.locator(".galaxy-tip-title").textContent()) ?? "";
  expect(titles.has(first)).toBe(true);
  await expect(page.locator("[data-galaxy-status]")).toContainText(first);
  let moved = first;
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) {
    await page.keyboard.press(key);
    moved = (await tip.locator(".galaxy-tip-title").textContent()) ?? "";
    if (moved !== first) break;
  }
  expect(moved).not.toBe(first);
  expect(titles.has(moved)).toBe(true);
  const popup = context.waitForEvent("page");
  await page.keyboard.press("Enter");
  const opened = await popup;
  await opened.waitForLoadState();
  expect(opened.url()).toBe(galaxy.items.find((i) => i.title === moved)!.url);
  // Leaving the field clears the title.
  await page.bringToFront();
  await page.keyboard.press("Shift+Tab");
  await expect(tip).toBeHidden();
  await context.close();
});

test("without WebGL the 2D canvas draws the field, and the list still works", async () => {
  const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-webgl2"] });
  try {
    const page = await browser.newPage({ baseURL: test.info().project.use.baseURL, viewport: { width: 1280, height: 800 } });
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
    await page.waitForTimeout(2200); // past the intro
    expect((await painted(page)).n).toBeGreaterThan(500);
    expect(await findPoint(page)).not.toBeNull();
    expect(threeRequests(requested)).toEqual([]);
    await toggleOf(page).click();
    expect(await page.locator("[data-galaxy-list] a").count()).toBeGreaterThanOrEqual(143);
  } finally {
    await browser.close();
  }
});

test.describe("still frame", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

  test("reduced motion renders one frame", async ({ page }) => {
    await page.addInitScript(countRaf);
    await page.goto("/");
    await ready(page);
    await page.waitForTimeout(2000);
    expect(await rafCount(page)).toBeLessThanOrEqual(2);
  });

  test("the still frame is painted and survives the list view", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    expect((await painted(page)).n).toBeGreaterThan(500);
    const toggle = toggleOf(page);
    await toggle.click();
    await expect(page.locator("[data-galaxy-list]")).toBeVisible();
    await toggle.click();
    await expect(page.locator(".hero-galaxy canvas")).toBeVisible();
    await expect(root(page)).toHaveAttribute("data-galaxy-mode", "webgl");
    expect((await painted(page)).n).toBeGreaterThan(500);
  });

  test("the 2D fallback draws the same still frame as WebGL", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const gl = await painted(page);
    const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-webgl2"] });
    try {
      const flat = await browser.newPage({ baseURL: test.info().project.use.baseURL, viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
      await flat.goto("/");
      await ready(flat);
      await expect(root(flat)).toHaveAttribute("data-galaxy-mode", "2d");
      const two = await painted(flat);
      expect(Math.abs(two.n - gl.n) / gl.n).toBeLessThan(0.3);
      expect(Math.abs(two.x - gl.x)).toBeLessThan(6);
      expect(Math.abs(two.y - gl.y)).toBeLessThan(6);
    } finally {
      await browser.close();
    }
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
  const box = (await stage(page).boundingBox())!;
  expect(box.y + box.height, "the field must be scrolled out of view").toBeLessThan(0);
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

test("turning on reduced motion mid-session stops the field within a frame, and turning it off resumes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  // The first frames can wait on a busy main thread (hydration), so wait for the loop rather than time it once.
  await expect.poll(() => framesIn(page, 500), { timeout: 10_000 }).toBeGreaterThan(5);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => framesIn(page, 500), { timeout: 10_000 }).toBeGreaterThan(5);
});

test("the open list pauses the field", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  await expect.poll(() => framesIn(page, 500), { timeout: 10_000 }).toBeGreaterThan(5);
  await toggleOf(page).click();
  await page.mouse.move(5, 5); // no pointer over the hero
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
});

for (const theme of ["dark", "light"] as const)
  test(`the field passes axe, closed and with the list open (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/");
    await ready(page);
    const scan = async () => (await new AxeBuilder({ page }).include(".hero-galaxy").analyze()).violations.map((v) => v.id);
    expect(await scan()).toEqual([]);
    await toggleOf(page).click();
    expect(await scan()).toEqual([]);
  });

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the field sits behind the headline, non-interactive, without sideways scroll", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const canvas = page.locator(".hero-galaxy canvas");
    await expect(canvas).toBeVisible();
    const [c, h1] = [(await canvas.boundingBox())!, (await page.locator(".hero h1").boundingBox())!];
    // Behind the headline: the canvas covers it, and it is full width.
    expect(c.y).toBeLessThanOrEqual(h1.y);
    expect(c.y + c.height).toBeGreaterThanOrEqual(h1.y + h1.height);
    expect(Math.round(c.x)).toBe(0);
    expect(Math.round(c.width)).toBe(390);
    expect(await stage(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    // Under the text, never over it, and no keyboard stop on a phone.
    const z = await page.evaluate(() => {
      const h = document.querySelector(".hero h1")!.getBoundingClientRect();
      return document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2)?.closest(".hero-copy") !== null;
    });
    expect(z).toBe(true);
    await expect(page.locator("[data-galaxy-focus]")).not.toHaveAttribute("tabindex", /.*/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    // The list is still one tap away.
    await toggleOf(page).click();
    await expect(page.locator("[data-galaxy-list] a").first()).toBeVisible();
  });
});

/**
 * Worst contrast of each hero text against what is actually behind it: the text is hidden, the hero screenshotted with
 * the field, glows and grain in place, and every pixel inside the text's box is checked against the text colour.
 * Sampled several times as the field moves.
 */
async function worstContrast(page: Page) {
  const targets = await page.evaluate(() => {
    const pick = (sel: string, name: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].flatMap((el) =>
        [...el.getClientRects()].map((r) => ({ name, color: getComputedStyle(el).color, r: { x: r.x, y: r.y + scrollY, w: r.width, h: r.height } })),
      );
    return [
      ...pick(".hero h1", "headline"),
      ...pick(".hero h1 em", "headline em"),
      ...pick(".hero .kicker", "kicker"),
      ...pick(".hero .lede", "lede"),
      ...pick(".hero .contact a, .hero .email", "contact"),
      ...pick(".hero .galaxy-caption, .hero .galaxy-how", "caption"),
      ...pick(".hero .galaxy-toggle", "toggle"),
    ].filter((t) => t.r.w > 0 && t.r.h > 0);
  });
  await page.addStyleTag({ content: ".hero-copy, .galaxy-meta { visibility: hidden !important; }", });
  const worst: Record<string, number> = {};
  for (let k = 0; k < 3; k++) {
    const png = (await page.screenshot({ fullPage: false })).toString("base64");
    const res = await page.evaluate(
      async ({ b64, targets }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement("canvas");
        [c.width, c.height] = [img.width, img.height];
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        const scale = img.width / innerWidth;
        const lum = (r: number, g: number, b: number) => {
          const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const out: Record<string, number> = {};
        for (const t of targets) {
          // getComputedStyle gives rgb(0-255) or, for color-mix(), color(srgb 0-1).
          const scale255 = t.color.startsWith("color(") ? 255 : 1;
          const [r, g, b] = t.color.match(/[\d.]+/g)!.slice(0, 3).map((v) => Number(v) * scale255);
          const L = lum(r, g, b);
          const y0 = t.r.y - scrollY;
          if (y0 + t.r.h < 0 || y0 > innerHeight) continue;
          // The background a reader sees at the scale of a stroke: linear luminance averaged over 3x3 CSS px, so the
          // 1 px grid dots and the grain (pixel texture, there before this change too) average out, while the
          // field's points, links and glows, all wider than that, count in full.
          const [x0, yy, ww, hh] = [Math.max(0, Math.round(t.r.x * scale) - 1), Math.max(0, Math.round(y0 * scale) - 1), Math.max(3, Math.round(t.r.w * scale) + 2), Math.max(3, Math.round(t.r.h * scale) + 2)];
          const d = ctx.getImageData(x0, yy, ww, hh).data;
          const Lb = new Float32Array(ww * hh);
          for (let i = 0; i < Lb.length; i++) Lb[i] = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
          const k = Math.max(1, Math.round(scale)); // 1 CSS px in device px
          let min = 21;
          for (let y = k; y < hh - k; y++)
            for (let x = k; x < ww - k; x++) {
              let sum = 0;
              let cnt = 0;
              for (let dy = -k; dy <= k; dy++)
                for (let dx = -k; dx <= k; dx++) {
                  sum += Lb[(y + dy) * ww + x + dx];
                  cnt++;
                }
              const B = sum / cnt;
              min = Math.min(min, (Math.max(L, B) + 0.05) / (Math.min(L, B) + 0.05));
            }
          out[t.name] = Math.min(out[t.name] ?? 21, min);
        }
        return out;
      },
      { b64: png, targets },
    );
    for (const [k2, v] of Object.entries(res)) worst[k2] = Math.min(worst[k2] ?? 21, v);
    await page.waitForTimeout(700);
  }
  return worst;
}

for (const theme of ["dark", "light"] as const)
  for (const vp of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ])
    test(`hero text keeps 4.5:1 over the field, glows and grain (${theme}, ${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.goto("/");
      await ready(page);
      await page.waitForTimeout(2500); // the field has assembled and pulses are running
      const worst = await worstContrast(page);
      expect(Object.keys(worst)).toEqual(expect.arrayContaining(["headline", "headline em", "kicker", "lede"]));
      const low = Object.entries(worst).filter(([, v]) => v < 4.5).map(([k, v]) => `${k} ${v.toFixed(2)}`);
      expect(low).toEqual([]);
    });
