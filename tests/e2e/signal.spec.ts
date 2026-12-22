import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, chromium, type Page } from "@playwright/test";
import { buildSignal, dayLabel } from "../../src/visual/signal";
import { lanes, VB_H } from "../../src/visual/signal-geometry";

// The hero's commit signal (src/visual/CommitSignal.astro, src/visual/signal-field.ts), checked against the same
// snapshot the page is built from.
const snapshot = JSON.parse(readFileSync("data/github.json", "utf8"));
const repos = (JSON.parse(readFileSync("content/repos.json", "utf8")).repos as { name: string }[]).map((r) => r.name);
const sig = buildSignal(snapshot.commits, repos, new Date(snapshot.fetchedAt));
const n = sig.days.length;
const L = lanes(repos.length);
const lastActive = sig.days.reduce((a, _, d) => (sig.channels.some((c) => c.counts[d] > 0) ? d : a), n - 1);
const THREE_CHUNK = /\/_astro\/(galaxy-webgl|three)[^/]*\.js/;

const root = (page: Page) => page.locator(".hero [data-signal]");
const ready = (page: Page) => expect(page.locator(".hero [data-signal-ready]")).toHaveCount(1, { timeout: 15_000 });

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
/** Running means a few frames in a second and a half: a frame can take a while to raster without a GPU (the test
 * browser draws in software), and a stopped loop asks for at most one. */
const running = (page: Page) => expect.poll(() => framesIn(page, 1500), { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
async function framesIn(page: Page, ms: number) {
  const start = await rafCount(page);
  await page.waitForTimeout(ms);
  return (await rafCount(page)) - start;
}

/** Pixels the canvas has drawn (alpha above zero), read in the page. */
const drawn = (page: Page) =>
  page.locator(".hero .sig-canvas").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let k = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) k++;
    return k;
  });

/** Where a day and a lane sit on screen, from the plot's box (the window's first day at its left, today at its right). */
async function at(page: Page, day: number, vb: number) {
  const b = (await page.locator(".hero [data-signal-plot]").boundingBox())!;
  return { x: b.x + (day / (n - 1)) * b.width, y: b.y + (vb / VB_H) * b.height };
}

test("the server renders a complete static frame: a baseline per repo, a band only where there were commits", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: test.info().project.use.baseURL, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(root(page).locator(".sig-ch")).toHaveCount(repos.length);
  await expect(root(page).locator(".sig-base")).toHaveCount(repos.length);
  await expect(root(page).locator(".sig-band")).toHaveCount(sig.channels.filter((c) => c.total > 0).length);
  expect((await root(page).locator(".sig-static").boundingBox())!.width).toBeGreaterThan(600);
  await expect(root(page).locator(".sig-caption")).toHaveText(/^12 months of commits, by repo/i);
  await expect(root(page).locator(".sig-caption")).toContainText("log scale");
  for (const c of sig.channels) await expect(root(page).locator(".sig-legend")).toContainText(`${c.repo} ${c.total.toLocaleString("en-US")}`);
  await expect(root(page).locator("canvas")).toHaveCount(0);
  // With nothing to read out, the pointer surface is a plain box: no role, not focusable.
  for (const a of ["role", "tabindex", "aria-valuenow"]) await expect(root(page).locator("[data-signal-scrub]")).not.toHaveAttribute(a, /.*/);
  await context.close();
});

test("after load a canvas draws the moving strands over it, without three.js", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await ready(page);
  await expect(root(page)).toHaveAttribute("data-signal-mode", "2d");
  const canvas = page.locator(".hero .sig-canvas");
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".hero .sig-stage")).toHaveAttribute("aria-hidden", "true");
  await expect.poll(() => drawn(page)).toBeGreaterThan(2000);
  // DPR is capped at 2: the backing store is never more than twice the CSS box.
  const ratio = await canvas.evaluate((c: HTMLCanvasElement) => c.width / c.getBoundingClientRect().width);
  expect(ratio).toBeLessThanOrEqual(2.01);
  await page.waitForTimeout(1500);
  expect(requested.filter((u) => THREE_CHUNK.test(u))).toEqual([]);
});

test("hover reads the real count of the day and repo under the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await ready(page);
  const readout = page.locator(".hero [data-signal-readout]");
  await expect(readout).toBeHidden();
  for (const [ch, day] of [
    [0, sig.channels[0].counts.indexOf(sig.channels[0].peak)],
    [1, sig.channels[1].counts.indexOf(sig.channels[1].peak)],
    [2, lastActive],
  ] as const) {
    const c = sig.channels[ch];
    const p = await at(page, day, L.base[ch]);
    await page.mouse.move(p.x - 30, p.y);
    await page.mouse.move(p.x, p.y, { steps: 3 });
    const n2 = c.counts[day];
    await expect(readout).toHaveText(`${dayLabel(sig.days[day])} · ${c.repo} · ${n2.toLocaleString("en-US")} ${n2 === 1 ? "commit" : "commits"}`);
  }
  await page.mouse.move(5, 5);
  await expect(readout).toBeHidden();
});

test("keyboard: a slider over the days that reads every repo's count", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await ready(page);
  const slider = page.getByRole("slider", { name: /commits per day, by repo/i });
  await expect(slider).toHaveCount(1);
  await expect(slider).toHaveAttribute("aria-valuemin", "0");
  await expect(slider).toHaveAttribute("aria-valuemax", String(n - 1));
  await expect(slider).toHaveAttribute("aria-valuenow", String(lastActive));
  const text = (d: number) =>
    `${dayLabel(sig.days[d])}: ${sig.channels.map((c) => `${c.repo} ${c.counts[d].toLocaleString("en-US")} ${c.counts[d] === 1 ? "commit" : "commits"}`).join(", ")}`;
  await expect(slider).toHaveAttribute("aria-valuetext", text(lastActive));
  await slider.focus();
  await expect(page.locator(".hero [data-signal-readout]")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuenow", String(lastActive - 1));
  await expect(slider).toHaveAttribute("aria-valuetext", text(lastActive - 1));
  await page.keyboard.press("PageDown");
  await expect(slider).toHaveAttribute("aria-valuenow", String(lastActive - 8));
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", String(n - 1));
  const axe = await new AxeBuilder({ page }).include(".hero").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(page.locator(".hero [data-signal-readout]")).toBeHidden();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("one complete still frame, drawn without a frame loop", async ({ page }) => {
    await page.addInitScript(countRaf);
    await page.goto("/");
    await ready(page);
    await expect(root(page)).toHaveAttribute("data-signal-mode", "static");
    expect(await drawn(page)).toBeGreaterThan(2000);
    const start = await rafCount(page);
    await page.waitForTimeout(1500);
    expect((await rafCount(page)) - start).toBe(0);
    await expect(page.locator(".hero .sig-head")).toHaveCSS("opacity", "0");
  });
});

test("turning on reduced motion mid-session stops the loop within a frame, and turning it off resumes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  await running(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
  expect(await drawn(page)).toBeGreaterThan(2000); // the still frame, not an empty canvas
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await running(page);
});

test("the loop pauses off screen and while the tab is hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await ready(page);
  await running(page);
  // The footer: the hero and the galaxy are both off screen.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await running(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(100);
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
});

/**
 * The lowest contrast between an element's text and the background right under and around its letters (within 2 px).
 * The drawing is frozen, the box is shot twice, with the text and with the text transparent (a halo, being background,
 * stays), and the letters are the pixels that differ. WCAG treats a wide halo around letters as their background.
 */
async function worstContrast(page: Page, selector: string) {
  const el = page.locator(selector).first();
  const box = (await el.boundingBox())!;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  const text = (await page.screenshot({ clip: box })).toString("base64");
  await el.evaluate((e) => e.setAttribute("data-ct", ""));
  const hide = await page.addStyleTag({ content: "[data-ct], [data-ct] * { color: transparent !important; }" });
  const ground = (await page.screenshot({ clip: box })).toString("base64");
  await hide.evaluate((s) => (s as HTMLElement).remove());
  await page.locator("[data-ct]").evaluate((e) => e.removeAttribute("data-ct"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const color = await el.evaluate((e) => getComputedStyle(e).color);
  return page.evaluate(
    async ({ text, ground, color }) => {
      const pixels = async (b64: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement("canvas");
        [c.width, c.height] = [img.width, img.height];
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return { d: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const A = await pixels(text);
      const B = await pixels(ground);
      const { w, h } = A;
      const probe = document.createElement("canvas").getContext("2d")!;
      probe.fillStyle = color;
      probe.fillRect(0, 0, 1, 1);
      const fgRgb = probe.getImageData(0, 0, 1, 1).data;
      const lin = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      const lum = (d: ArrayLike<number>, i: number) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
      const fg = lum(fgRgb, 0);
      const R = 2;
      const near = new Uint8Array(w * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) <= 24) continue;
          for (let dy = -R; dy <= R; dy++)
            for (let dx = -R; dx <= R; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h) near[(y + dy) * w + x + dx] = 1;
        }
      let worst = 99;
      let letters = 0;
      for (let p = 0; p < w * h; p++) {
        if (!near[p]) continue;
        letters++;
        const bg = lum(B.d, p * 4);
        worst = Math.min(worst, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05));
      }
      return { worst, letters };
    },
    { text, ground, color },
  );
}

for (const theme of ["dark", "light"] as const) {
  test.describe(`${theme}: the copy over the drawing`, () => {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ])
      test(`keeps at least 4.5:1 at ${vp.width} px`, async ({ page }) => {
        test.setTimeout(60_000); // eight screenshots, every pixel read back
        await page.setViewportSize(vp);
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto("/");
        await ready(page);
        await page.waitForTimeout(3000); // written on, playhead under way
        const low: string[] = [];
        for (const s of [".hero .hero-kicker", ".hero h1", ".hero h1 em", ".hero .lede"]) {
          const r = await worstContrast(page, s);
          expect(r.letters, s).toBeGreaterThan(500);
          if (r.worst < 4.5) low.push(`${s} ${r.worst.toFixed(2)}`);
        }
        expect(low).toEqual([]);
      });
  });
}

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("runs dimmed behind the headline, above the lede, with nothing to tap or focus", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const h1 = (await page.locator(".hero h1").boundingBox())!;
    const lede = (await page.locator(".hero .lede").boundingBox())!;
    const stage = (await page.locator(".hero .sig-stage").boundingBox())!;
    expect(stage.y).toBeLessThan(h1.y + h1.height / 2);
    expect(stage.y + stage.height).toBeGreaterThan(h1.y + h1.height / 2);
    // Every band, at its widest, ends above the lede.
    const bands = await page.locator(".hero .sig-band").evaluateAll((ps) => ps.map((p) => p.getBoundingClientRect().bottom));
    expect(Math.max(...bands)).toBeLessThanOrEqual(lede.y);
    expect(Number(await page.locator(".hero .sig-frame").evaluate((e) => getComputedStyle(e).opacity))).toBeLessThanOrEqual(0.5);
    await expect(page.locator(".hero [data-signal-scrub]")).toBeHidden();
    await expect(page.getByRole("slider")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test("with no WebGL at all it is the same picture: the signal never needed it", async () => {
  const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-webgl2"] });
  try {
    const page = await browser.newPage({ baseURL: test.info().project.use.baseURL, viewport: { width: 1440, height: 900 } });
    await page.goto("/");
    await ready(page);
    await expect(root(page)).toHaveAttribute("data-signal-mode", "2d");
    await expect.poll(() => drawn(page)).toBeGreaterThan(2000);
  } finally {
    await browser.close();
  }
});

test("if the canvas cannot draw, the static frame stays and the signal says so", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(root(page)).toHaveAttribute("data-signal-mode", "none", { timeout: 15_000 });
  await expect(root(page).locator(".sig-static")).toBeVisible();
  await expect(root(page).locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test("print and forced colours keep the caption and legend, not the drawing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await ready(page);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".hero .sig-stage")).toBeHidden();
  await expect(page.locator(".hero .sig-legend")).toBeVisible();
  await page.emulateMedia({ media: "screen", forcedColors: "active" });
  await expect(page.locator(".hero .sig-stage")).toBeHidden();
  await expect(page.locator(".hero .sig-caption")).toBeVisible();
});
