import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// The motion layer starts after load, at idle, and marks <html data-motion="on"> once it has run.
const motionReady = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-motion", "on", { timeout: 20_000 });

/** Text a screen reader gets from an element: aria-hidden and hidden subtrees are skipped. */
const accessibleTextFn = `(el) => {
  const walk = (n) => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1) return "";
    if (n.getAttribute("aria-hidden") === "true" || n.hidden) return "";
    const cs = getComputedStyle(n);
    if (cs.display === "none" || cs.visibility === "hidden") return "";
    return Array.from(n.childNodes).map(walk).join("");
  };
  return walk(el).replace(/\\s+/g, " ").trim();
}`;

/**
 * Records `probe(el)` for `selector` after every DOM change inside it (MutationObserver, so no state is missed however
 * slow the frames) and on every animation frame, until `stop()`; returns the samples.
 */
async function startSampler(page: Page, selector: string, probe: string) {
  await page.evaluate(
    ([sel, fn]) => {
      const el = document.querySelector(sel)!;
      const f = (0, eval)(fn) as (e: Element) => unknown;
      const w = window as unknown as { __samples: unknown[]; __sampling: boolean; __mo: MutationObserver };
      w.__samples = [];
      w.__sampling = true;
      w.__mo = new MutationObserver(() => w.__samples.push(f(el)));
      w.__mo.observe(el, { childList: true, subtree: true, characterData: true, attributes: true });
      const tick = () => {
        w.__samples.push(f(el));
        if (w.__sampling) requestAnimationFrame(tick);
      };
      tick();
    },
    [selector, probe] as const,
  );
  return async <T>() =>
    page.evaluate(() => {
      const w = window as unknown as { __samples: unknown[]; __sampling: boolean; __mo: MutationObserver };
      w.__sampling = false;
      w.__mo.disconnect();
      return w.__samples;
    }) as Promise<T[]>;
}

/** The section motion hooks that hold content back until it scrolls in; each must be on the page. */
const HOOKS = ["[data-reveal] > *", '[data-reveal="slide"] > *', '[data-reveal="chip"] > *', "[data-ripple] .hm-cell", "[data-grow] > *", "[data-timeline] > li"];

/** Elements under the motion hooks that are not fully shown and in place: faded, moved, blurred or scaled. */
const heldBack = (page: Page) =>
  page.evaluate((hooks) => {
    const bad: string[] = [];
    for (const sel of hooks)
      for (const e of document.querySelectorAll(sel)) {
        const cs = getComputedStyle(e);
        if (cs.opacity !== "1" || cs.transform !== "none" || cs.filter !== "none" || cs.translate !== "none" || cs.scale !== "none")
          bad.push(`${sel}: ${(e.textContent ?? "").trim().slice(0, 30)} (${cs.opacity} ${cs.transform} ${cs.filter})`);
      }
    return bad;
  }, HOOKS);

/** Scrolls so the element sits in the middle of the viewport (clear of the reveal's bottom margin). */
const centre = (loc: ReturnType<Page["locator"]>) => loc.evaluate((el) => el.scrollIntoView({ block: "center" }));

/** What the samples hold so far (startSampler), without stopping it. */
const samplesSoFar = <T>(page: Page) => page.evaluate(() => (window as unknown as { __samples: unknown[] }).__samples) as Promise<T[]>;

/**
 * Watches the heatmap on every frame until its ripple is over. Records, by frame number, when the latest, a middle and
 * the oldest week's first square shows, and how many frames squares first show in.
 */
async function watchRipple(page: Page) {
  await page.locator("#activity svg[data-ripple]").evaluate((svg) => {
    const cells = [...svg.querySelectorAll<SVGRectElement>("rect.hm-cell")];
    const pick = [cells[cells.length - 1], cells[Math.floor(cells.length / 2)], cells[0]];
    const shown = new Set<Element>();
    const w = window as unknown as { __rp: { seen: number[]; frames: number; done: boolean } };
    w.__rp = { seen: [-1, -1, -1], frames: 0, done: false };
    let frame = 0;
    const tick = () => {
      frame += 1;
      let fresh = 0;
      for (const c of cells)
        if (!shown.has(c) && Number(getComputedStyle(c).opacity) > 0.5) {
          shown.add(c);
          fresh += 1;
        }
      if (fresh) w.__rp.frames += 1;
      pick.forEach((c, i) => {
        if (w.__rp.seen[i] < 0 && shown.has(c)) w.__rp.seen[i] = frame;
      });
      if (svg.classList.contains("rp-wait") || svg.classList.contains("rp-live")) requestAnimationFrame(tick);
      else w.__rp.done = true;
    };
    requestAnimationFrame(tick);
  });
  return async () => {
    await expect.poll(() => page.evaluate(() => (window as unknown as { __rp: { done: boolean } }).__rp.done), { timeout: 15_000 }).toBe(true);
    return page.evaluate(() => (window as unknown as { __rp: { seen: number[]; frames: number } }).__rp);
  };
}

/** The heatmap after its ripple: the server markup again, every square shown. */
async function expectHeatmapAtRest(page: Page) {
  const map = page.locator("#activity svg[data-ripple]");
  await expect(map).not.toHaveClass(/rp-(wait|live)/);
  expect(await map.locator(".hm-cell").evaluateAll((cs) => cs.filter((c) => getComputedStyle(c).opacity !== "1").length)).toBe(0);
}

/** The theme's blue as a computed colour. */
const blue = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--blue)";
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });

/** The experience line as drawn (its ::before, scaled to the drawn share) and which role dots are filled blue. */
const timelineState = (page: Page, lit: string) =>
  page.locator("#experience ol[data-timeline]").evaluate((ol, lit) => {
    const line = getComputedStyle(ol, "::before").transform;
    return {
      drawn: line === "none" ? 0 : new DOMMatrix(line).d,
      lit: [...ol.children].map((li) => getComputedStyle(li, "::before").backgroundColor === lit),
    };
  }, lit);

/** Scrolls so the timeline's top is `y` px above the reading line, 62% down the viewport. */
const timelineTopAbove = (page: Page, y: number) =>
  page
    .locator("#experience ol[data-timeline]")
    .evaluate((ol, y) => window.scrollTo(0, ol.getBoundingClientRect().top + scrollY - innerHeight * 0.62 + y), y);

async function scrollThrough(page: Page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= height; y += 350) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
}

test("count-up ends at real value", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  const stat = page.locator('.stats [data-count="98"]');
  expect(await stat.evaluate((el) => el.getBoundingClientRect().top > innerHeight)).toBe(true);
  const stop = await startSampler(
    page,
    '.stats [data-count="98"]',
    `(el) => {
      const twin = el.querySelector('[aria-hidden="true"]');
      return { shown: twin ? twin.getAttribute("data-shown") ?? twin.textContent : el.textContent, text: el.textContent, name: (${accessibleTextFn})(el) };
    }`,
  );
  await stat.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const samples = await stop<{ shown: string; text: string; name: string }>();
  await expect(stat).toHaveText("98%");
  // It really counted: a lower value was on screen on the way up. The accessible text, and the DOM text that copy,
  // reader views and search see, were the real value in every sample.
  expect(samples.some((s) => /^\d+%$/.test(s.shown) && parseInt(s.shown, 10) < 98)).toBe(true);
  expect(new Set(samples.map((s) => s.name))).toEqual(new Set(["98%"]));
  expect(new Set(samples.map((s) => s.text))).toEqual(new Set(["98%"]));
});

test("a stat already in view at init stays as rendered", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const stop = await startSampler(
    page,
    '.stats [data-count="98"]',
    `(el) => ({ text: el.textContent, opacity: getComputedStyle(el.closest(".stat")).opacity })`,
  );
  await motionReady(page);
  await page.waitForTimeout(1500);
  const samples = await stop<{ text: string; opacity: string }>();
  expect(new Set(samples.map((s) => s.text))).toEqual(new Set(["98%"]));
  expect(new Set(samples.map((s) => s.opacity))).toEqual(new Set(["1"]));
});

test("decode keeps accessible text", async ({ page }) => {
  await page.goto("/");
  await motionReady(page);
  const h2 = page.locator("#experience-title");
  const title = (await h2.textContent())!.replace(/\s+/g, " ").trim();
  expect(title).toBe("Experience, with the numbers.");
  const stop = await startSampler(
    page,
    "#experience-title",
    `(el) => ({ name: (${accessibleTextFn})(el), overlay: el.querySelector('[aria-hidden="true"]')?.textContent?.replace(/\\s+/g, " ").trim() ?? null })`,
  );
  await h2.scrollIntoViewIfNeeded();
  await expect(h2).toHaveAccessibleName(title);
  await page.waitForTimeout(1200);
  await expect(h2.locator('[aria-hidden="true"]')).toHaveCount(0);
  const samples = await stop<{ name: string; overlay: string | null }>();
  // The decode ran (an overlay showed other glyphs), and the heading's name was the real title in every frame.
  expect(samples.some((s) => s.overlay !== null && s.overlay !== title)).toBe(true);
  expect(new Set(samples.map((s) => s.name))).toEqual(new Set([title]));
  // Afterwards the overlay is gone and the DOM is the plain title again.
  await expect(h2.locator('[aria-hidden="true"]')).toHaveCount(0);
  await expect(h2).toHaveText(title);
  await expect(h2).toHaveAccessibleName(title);
});

test("motion runs without reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await motionReady(page);
  // The background is decoration: hidden from assistive tech and never in the way of the pointer.
  const bg = page.locator(".bg");
  await expect(bg).toHaveAttribute("aria-hidden", "true");
  expect(await bg.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  const glow = page.locator(".bg-glow");
  expect(await glow.evaluate((el) => el.getAnimations().some((a) => a.playState === "running"))).toBe(true);
  await page.locator("#experience").scrollIntoViewIfNeeded();
  await expect(page.locator('.rail a[href="#experience"]')).toHaveAttribute("aria-current", "location");
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

  test("no animation, no frame loop, static rail and glow, content visible", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __raf: number };
      w.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => {
        w.__raf += 1;
        return raf(cb);
      };
    });
    await page.goto("/");
    await page.waitForLoadState("load");
    await page.waitForTimeout(1500); // past the idle start
    await scrollThrough(page);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);

    const rail = page.locator("nav.rail");
    await expect(rail).toBeVisible();
    await expect(rail).toHaveAttribute("aria-label", "Sections");
    expect(await rail.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    const glow = page.locator(".bg-glow");
    await expect(glow).toHaveCount(1);
    expect(await glow.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    expect(await glow.evaluate((el) => el.getAnimations().length)).toBe(0);

    // No frame loop: nothing asks for animation frames while the page sits still.
    await page.evaluate(() => ((window as unknown as { __raf: number }).__raf = 0));
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => (window as unknown as { __raf: number }).__raf)).toBe(0);

    // Content is fully visible and in place, under every motion hook; the timeline keeps its server look.
    for (const sel of HOOKS) expect(await page.locator(sel).count(), sel).toBeGreaterThan(0);
    expect(await heldBack(page)).toEqual([]);
    expect(await page.locator(".tl-live, .tl-lit, .rp-wait, .gr-wait, .em-sweep, .is-lit").count()).toBe(0);
    await expect(page.locator('.stats [data-count="98"]')).toHaveText("98%");
    // The now line goes through the same gate: no typing, no caret.
    await expect(page.locator(".now-line .now-caret")).toHaveCount(0);
  });
});

for (const [width, height] of [
  [1280, 720],
  [390, 844],
] as const) {
  test(`no layout shift (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // Fonts arrive well after first paint, so every swap from the fallback lands on screen.
    await page.route(/\.woff2$/, async (route) => {
      await new Promise((r) => setTimeout(r, 700));
      await route.continue();
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
          if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/");
    await motionReady(page);
    await scrollThrough(page);
    await page.waitForTimeout(1500);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls).toBeLessThan(0.05);
  });
}

test.describe("rail", () => {
  test("lists the sections as real links and lights the current one", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const rail = page.locator("nav.rail");
    await expect(rail).toHaveAttribute("aria-label", "Sections");
    await expect(rail).toBeVisible();
    const hrefs = await rail.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(hrefs).toEqual(["#intro", "#runs", "#activity", "#open-source", "#experience", "#contact"]);
    for (const href of hrefs) await expect(page.locator(href!)).toHaveCount(1);
    await expect(rail.locator("a")).toHaveText([/Intro/, /Runs/, /Activity/, /Open source/i, /Experience/, /Contact/]);
    await motionReady(page);
    await page.locator("#open-source").scrollIntoViewIfNeeded();
    await expect(rail.locator('a[href="#open-source"]')).toHaveAttribute("aria-current", "location");
    await expect(rail.locator("a[aria-current]")).toHaveCount(1);
  });

  test("is hidden below 1024px", async ({ page }) => {
    await page.setViewportSize({ width: 1023, height: 800 });
    await page.goto("/");
    await expect(page.locator("nav.rail")).toBeHidden();
  });

  test.describe("forced colors", () => {
    test.use({ forcedColors: "active", viewport: { width: 1280, height: 800 } });
    test("stays visible in high-contrast mode", async ({ page }) => {
      await page.goto("/");
      const rail = page.locator("nav.rail");
      await expect(rail).toBeVisible();
      const dot = rail.locator(".rail-dot").first();
      const box = await dot.boundingBox();
      expect(box!.width).toBeGreaterThan(3);
      // The tick is drawn in a system colour, so the forced palette cannot erase it.
      const bg = await dot.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bg).not.toBe("rgba(0, 0, 0, 0)");
    });
  });
});

test("content is visible without JavaScript", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.goto("/");
  expect(await page.locator("[data-reveal] > *").count()).toBeGreaterThan(5);
  for (const sel of HOOKS) expect(await page.locator(sel).count(), sel).toBeGreaterThan(0);
  expect(await heldBack(page)).toEqual([]);
  await expect(page.locator('.stats [data-count="98"]')).toHaveText("98%");
  // The motion stylesheet comes only with the motion chunk.
  expect(await page.evaluate(() => [...document.styleSheets].some((s) => [...s.cssRules].some((r) => r.cssText.includes(".rv-chip"))))).toBe(false);
  await ctx.close();
});

test("reveals fade and rise below the fold, then settle", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  const tile = page.locator(".tiles > *").first();
  // Below the fold at init: held back by the script, not by the server HTML.
  expect(await tile.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await centre(tile);
  await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).opacity), { timeout: 10_000 }).toBe("1");
  await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).transform), { timeout: 10_000 }).toBe("none");
});

test("magnetic buttons move at most 6px toward a fine pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await motionReady(page);
  const btn = page.locator(".hero .btn.primary");
  const box = (await btn.boundingBox())!;
  // Inside the pill (its rounded corners are outside the hit area), toward the lower right.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.8, { steps: 4 });
  const offset = () =>
    btn.evaluate((el) => {
      const t = getComputedStyle(el).translate;
      const [x = "0px", y = "0px"] = t === "none" ? [] : t.split(" ");
      return [parseFloat(x), parseFloat(y)];
    });
  // It settles toward the pointer (lower right), and the pull never exceeds 6 px.
  await expect.poll(async () => (await offset())[0]).toBeGreaterThan(3);
  await page.waitForTimeout(400);
  const [dx, dy] = await offset();
  expect(dy).toBeGreaterThan(1);
  expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(6.01);
  await page.mouse.move(5, 5);
  await expect.poll(() => btn.evaluate((el) => getComputedStyle(el).translate), { timeout: 2000 }).toMatch(/^(none|0px( 0px)?)$/);
});

test("the tile spotlight follows a fine pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await motionReady(page);
  const tile = page.locator(".tile").first();
  await tile.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 30);
  await page.mouse.move(box.x + 60, box.y + 50, { steps: 3 });
  await expect
    .poll(() => tile.evaluate((el) => [el.style.getPropertyValue("--mx"), el.style.getPropertyValue("--my")].join(",")))
    .toBe("60px,50px");
});

test.describe("coarse pointer", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("no magnetic or spotlight effect", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const btn = page.locator(".hero .btn.primary");
    const box = (await btn.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.8, { steps: 4 });
    await page.waitForTimeout(400);
    expect(await btn.evaluate((el) => getComputedStyle(el).translate)).toBe("none");
    const tile = page.locator(".tile").first();
    await tile.scrollIntoViewIfNeeded();
    const tb = (await tile.boundingBox())!;
    await page.mouse.move(tb.x + 40, tb.y + 40, { steps: 3 });
    await page.waitForTimeout(300);
    expect(await tile.evaluate((el) => el.style.getPropertyValue("--mx"))).toBe("");
  });
});

test("the glow pauses while the tab is hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await motionReady(page);
  const state = () => page.locator(".bg-glow").evaluate((el) => el.getAnimations()[0]?.playState);
  expect(await state()).toBe("running");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(state).toBe("paused");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(state).toBe("running");
});

/** Records, from the first script on the page, when the galaxy reported ready (performance.now(), 0 if never). */
const watchGalaxyReady = () => {
  const w = window as unknown as { __galaxyReady: number };
  w.__galaxyReady = 0;
  new MutationObserver(() => {
    if (!w.__galaxyReady && document.querySelector("[data-galaxy-ready]")) w.__galaxyReady = performance.now();
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-galaxy-ready"] });
};
const motionChunkStart = (page: Page) =>
  page.evaluate(() => {
    const e = performance.getEntriesByType("resource").find((r) => /\/_astro\/motion\.[^/]+\.js$/.test(r.name));
    return e ? e.startTime : -1;
  });

test.describe("start", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  const loadEnd = (page: Page) =>
    page.evaluate(() => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).loadEventEnd);

  test("the motion chunk is fetched only after the galaxy's first seconds", async ({ page }) => {
    await page.addInitScript(watchGalaxyReady);
    await page.goto("/");
    await motionReady(page);
    const ready = await page.evaluate(() => (window as unknown as { __galaxyReady: number }).__galaxyReady);
    expect(ready).toBeGreaterThan(0);
    expect(await motionChunkStart(page)).toBeGreaterThanOrEqual(ready + 1900);
  });

  test("a galaxy with no data lets motion start straight away", async ({ page }) => {
    await page.addInitScript(watchGalaxyReady);
    await page.route("/", async (route) => {
      const res = await route.fetch();
      const html = (await res.text()).replace(/(<script type="application\/json" data-galaxy-points[^>]*>)[\s\S]*?(<\/script>)/, "$1[]$2");
      await route.fulfill({ response: res, body: html });
    });
    await page.goto("/");
    await expect(page.locator('.hero-galaxy [data-galaxy-mode="none"]')).toHaveCount(1, { timeout: 15_000 });
    await motionReady(page);
    expect(await page.evaluate(() => (window as unknown as { __galaxyReady: number }).__galaxyReady)).toBe(0);
    expect(await motionChunkStart(page)).toBeLessThan((await loadEnd(page)) + 8000);
  });

  test("motion still starts when the galaxy script never runs", async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(watchGalaxyReady);
    await page.route(/\/_astro\/Galaxy\.astro_astro_type_script[^/]*\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "on", { timeout: 40_000 });
    expect(await page.evaluate(() => (window as unknown as { __galaxyReady: number }).__galaxyReady)).toBe(0);
    expect(await motionChunkStart(page)).toBeGreaterThanOrEqual((await loadEnd(page)) + 11_000);
  });
});

test("stats print their real values", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // The server text of every stat, read before any script runs.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      (window as unknown as { __stats: string[] }).__stats = [...document.querySelectorAll(".stats [data-count]")].map(
        (e) => e.textContent ?? "",
      );
    });
  });
  await page.goto("/");
  await motionReady(page);
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  const server = await page.evaluate(() => (window as unknown as { __stats: string[] }).__stats);
  expect(server.length).toBe(7);
  const now = await page.locator(".stats [data-count]").evaluateAll((els) =>
    els.map((e) => ({
      text: e.textContent ?? "",
      numbers: (e.textContent ?? "").match(/\d[\d,]*/g)?.length ?? 0,
      twin: [...e.querySelectorAll('[aria-hidden="true"]')].some((t) => getComputedStyle(t).display !== "none"),
      color: getComputedStyle(e).color,
    })),
  );
  expect(now.map((n) => n.text)).toEqual(server);
  for (const n of now) {
    expect(n.numbers, n.text).toBe(1);
    expect(n.twin, n.text).toBe(false);
    expect(n.color, n.text).not.toBe("rgba(0, 0, 0, 0)");
  }
});

test.describe("landmarks", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("the top bar and the rail are distinct navigation landmarks", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("header nav")).toHaveAttribute("aria-label", "Primary");
    await expect(page.locator("nav.rail")).toHaveAttribute("aria-label", "Sections");
    const { violations } = await new AxeBuilder({ page }).withRules(["landmark-unique"]).analyze();
    expect(violations.map((v) => v.nodes.map((n) => n.target.join(" ")))).toEqual([]);
  });
});

test("turning on reduced motion mid-session stops the layer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);
  await scrollThrough(page);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await page.locator(".rv, .decode, .trace.is-pending, .trace.is-drawing").count()).toBe(0);
  expect(await page.locator(".tl-live, .tl-lit, .rp-wait, .rp-live, .gr-wait, .em-sweep, .is-lit").count()).toBe(0);
  expect(await heldBack(page)).toEqual([]);
  expect(await page.locator(".tile").evaluateAll((ts) => ts.filter((t) => getComputedStyle(t).transform !== "none").length)).toBe(0);
  await expect(page.locator('.stats [data-count="98"]')).toHaveText("98%");
});

test("switching reduced motion on stops the ripple, the bar and the timeline mid-flight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  // A role's dot lit first (it goes back to plain when the layer stops), then the heatmap mid-ripple.
  const lit = await blue(page);
  await timelineTopAbove(page, 40);
  await expect.poll(async () => (await timelineState(page, lit)).lit[0], { timeout: 10_000 }).toBe(true);
  await centre(page.locator("#activity .hm-scroll"));
  await page.waitForTimeout(150); // squares mid-ripple
  expect(await page.evaluate(() => document.getAnimations().length)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);
  const left = await page.evaluate(() =>
    document.getAnimations().map((a) => {
      const t = (a.effect as KeyframeEffect | null)?.target;
      const name = "animationName" in a ? a.animationName : "transitionProperty" in a ? a.transitionProperty : "script";
      return `${String(name)} on ${t?.tagName}.${t?.getAttribute("class")}`;
    }),
  );
  expect(left).toEqual([]);
  expect(await heldBack(page)).toEqual([]);
  expect((await timelineState(page, lit)).lit.some(Boolean)).toBe(false);
  // No frame loop afterwards, even while scrolling the timeline.
  await page.evaluate(() => {
    const w = window as unknown as { __raf: number };
    w.__raf = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => ((w.__raf += 1), raf(cb));
  });
  await page.locator("#experience .timeline").scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __raf: number }).__raf)).toBe(0);
  await expect(page.locator(".tl-live")).toHaveCount(0);
});

test.describe("forced colors decode", () => {
  test.use({ forcedColors: "active", viewport: { width: 1280, height: 720 } });
  test("headings never decode in high-contrast mode", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const stop = await startSampler(page, "#experience-title", `(el) => !!el.querySelector(".decode") || el.classList.contains("decoding")`);
    await page.locator("#experience-title").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    expect((await stop<boolean>()).some(Boolean)).toBe(false);
  });
});

for (const width of [1024, 1100]) {
  test(`the rail keeps clear of the content (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const gap = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      const left = main.getBoundingClientRect().left + parseFloat(getComputedStyle(main).paddingLeft);
      let right = 0;
      for (const el of document.querySelectorAll("nav.rail a, nav.rail .rail-dot, nav.rail .rail-text, nav.rail .rail-track")) {
        if (getComputedStyle(el).opacity === "0" && el.tagName !== "A") continue;
        right = Math.max(right, el.getBoundingClientRect().right);
      }
      return left - right;
    });
    expect(gap).toBeGreaterThanOrEqual(16);
  });
}

test("switching reduced motion on with a run tile lit leaves no transition running", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  const tile = page.locator(".tile").first();
  await centre(tile);
  await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).opacity), { timeout: 10_000 }).toBe("1");
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await expect.poll(() => tile.evaluate((el) => getComputedStyle(el, "::after").opacity), { timeout: 10_000 }).toBe("1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);
  const left = await page.evaluate(() =>
    document.getAnimations().map((a) => {
      const e = a.effect as KeyframeEffect | null;
      const name = "transitionProperty" in a ? a.transitionProperty : "animationName" in a ? a.animationName : "script";
      return `${String(name)} on ${e?.target?.getAttribute("class")}${e?.pseudoElement ?? ""}`;
    }),
  );
  expect(left).toEqual([]);
  expect(await tile.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("0");
});

test("a printout shows every role's dot as the server draws it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  const lit = await blue(page);
  await timelineTopAbove(page, 40); // the first dot lit, the rest not yet
  await expect.poll(async () => (await timelineState(page, lit)).lit[0], { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  const dots = await page.locator("#experience ol[data-timeline] > li").evaluateAll((lis) =>
    lis.map((li) => {
      const cs = getComputedStyle(li, "::before");
      return [cs.borderTopColor, cs.backgroundColor];
    }),
  );
  // All alike: the blue ring on the page colour, as without the motion layer.
  for (const [border, fill] of dots) {
    expect(border).toBe(lit);
    expect(fill).not.toBe(lit);
  }
  expect(new Set(dots.map((d) => d.join()))).toEqual(new Set([dots[0].join()]));
});

test("at 400% zoom (a 320 x 256 viewport) nothing stays held back", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 256 });
  await page.goto("/");
  await motionReady(page);
  // Down the whole page in steps of half the viewport, each position rendered (two frames) before the next, as a
  // reader would see it; then let everything settle. Every element taller than the viewport is in view at some point.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= height; y += 128) {
    await page.evaluate(
      (top) =>
        new Promise<void>((done) => {
          window.scrollTo(0, top);
          requestAnimationFrame(() => requestAnimationFrame(() => done()));
        }),
      y,
    );
  }
  await expect.poll(() => heldBack(page), { timeout: 20_000 }).toEqual([]);
  await expectHeatmapAtRest(page);
});

test.describe("heatmap on narrow screens", () => {
  for (const width of [320, 280]) {
    test(`ripples in from the latest weeks and ends fully shown (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/");
      await motionReady(page);
      const done = await watchRipple(page);
      await centre(page.locator("#activity .hm-scroll"));
      const rp = await done();
      const [latest, , oldest] = rp.seen;
      expect(latest).toBeGreaterThan(0);
      expect(latest).toBeLessThanOrEqual(oldest);
      await expectHeatmapAtRest(page);
    });
  }
});

test.describe("section motion", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("tiles, rows and chips reveal staggered in reading order, then settle", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    // Start states, below the fold: tiles rise out of a blur, rows slide in from the left, chips rise; the large blocks
    // (roles, the activity columns and the heatmap block) rise without the blur.
    const start = await page.evaluate(() => {
      const look = (sel: string) => {
        const e = document.querySelector(sel)!;
        const cs = getComputedStyle(e);
        const m = new DOMMatrix(cs.transform === "none" ? undefined : cs.transform);
        return { opacity: cs.opacity, blurred: cs.filter.includes("blur"), x: m.m41, y: m.m42 };
      };
      return {
        tile: look(".tiles > *"),
        row: look('#open-source tbody[data-reveal="slide"] > tr'),
        chip: look('.chips[data-reveal="chip"] > li'),
        role: look("#experience .timeline > li"),
        cols: look("#activity .cols > *"),
        viz: look("#activity .viz > *"),
      };
    });
    expect(start.tile).toMatchObject({ opacity: "0", blurred: true });
    expect(start.tile.y).toBeGreaterThan(0);
    expect(start.row).toMatchObject({ opacity: "0", blurred: true });
    expect(start.row.x).toBeLessThan(0);
    expect(start.chip).toMatchObject({ opacity: "0", blurred: true });
    expect(start.chip.y).toBeGreaterThan(0);
    for (const block of [start.role, start.cols, start.viz]) {
      expect(block).toMatchObject({ opacity: "0", blurred: false });
      expect(block.y).toBeGreaterThan(0);
    }
    // Chips in a group come in one after another, left to right: on every frame each chip is at most as far in as the
    // one before it, and on some frame the first is clearly ahead of the fourth.
    const chips = '#experience .chips[data-reveal="chip"]';
    const stop = await startSampler(page, chips, `(el) => [...el.children].slice(0, 4).map((c) => Number(getComputedStyle(c).opacity))`);
    await centre(page.locator(chips).first());
    await expect
      .poll(async () => (await samplesSoFar<number[]>(page)).at(-1)?.every((o) => o === 1), { timeout: 10_000 })
      .toBe(true);
    const samples = await stop<number[]>();
    for (const o of samples) for (let i = 1; i < o.length; i++) expect(o[i]).toBeLessThanOrEqual(o[i - 1] + 0.02);
    expect(samples.some((o) => o[0] - o[3] > 0.1)).toBe(true);
    // Everything settles back to the plain server markup.
    const row = page.locator('#open-source tbody[data-reveal="slide"] > tr').first();
    await centre(row);
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).transform), { timeout: 10_000 }).toBe("none");
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).filter), { timeout: 10_000 }).toBe("none");
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).opacity), { timeout: 10_000 }).toBe("1");
  });

  test("the heatmap ripples in week by week, latest first", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const map = page.locator("#activity svg[data-ripple]");
    expect(await map.locator(".hm-cell").first().evaluate((c) => getComputedStyle(c).opacity)).toBe("0");
    const done = await watchRipple(page);
    await centre(page.locator("#activity .hm-scroll"));
    const rp = await done();
    const [latest, middle, oldest] = rp.seen;
    // From the latest week back to the oldest (a slow frame can show neighbours together, never out of order)...
    expect(latest).toBeGreaterThan(0);
    expect(latest).toBeLessThanOrEqual(middle);
    expect(middle).toBeLessThanOrEqual(oldest);
    expect(latest).toBeLessThan(oldest);
    // ...over many frames, not the whole year at once.
    expect(rp.frames).toBeGreaterThanOrEqual(4);
    await expectHeatmapAtRest(page);
  });

  test("the language bar grows in as one sweep", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    // Each segment's drawn share of its laid-out width (segments of 4 px or more), on every frame.
    const bar = "#activity [data-grow]";
    const stop = await startSampler(
      page,
      bar,
      `(b) => [...b.children]
        .map((s) => [s.getBoundingClientRect().width, parseFloat(getComputedStyle(s).width)])
        .filter(([, w]) => w >= 4)
        .map(([drawn, w]) => drawn / w)`,
    );
    await centre(page.locator(bar));
    await expect
      .poll(async () => (await samplesSoFar<number[]>(page)).at(-1)?.every((p) => Math.abs(p - 1) < 0.001), { timeout: 10_000 })
      .toBe(true);
    const samples = await stop<number[]>();
    // It starts empty, grows gradually, and each segment starts only once the one before it is full.
    expect(samples[0].every((p) => p < 0.001)).toBe(true);
    expect(samples.some((ps) => ps.some((p) => p > 0.05 && p < 0.95))).toBe(true);
    for (const ps of samples) for (let i = 1; i < ps.length; i++) if (ps[i] > 0.02) expect(ps[i - 1]).toBeGreaterThan(0.97);
    // The smallest segments, last in the sweep, finish too: the bar is the server markup again.
    await expect
      .poll(() => page.locator(`${bar} > *`).evaluateAll((ss) => ss.filter((s) => getComputedStyle(s).transform !== "none").length), { timeout: 10_000 })
      .toBe(0);
  });

  test("the experience line draws with the scroll and lights each dot it passes", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const lit = await blue(page);
    const state = () => timelineState(page, lit);
    // The list's top just above the reading line: drawn a little, the first dot lit, the last one not.
    await timelineTopAbove(page, 40);
    await expect.poll(async () => (await state()).lit[0], { timeout: 10_000 }).toBe(true);
    let s = await state();
    expect(s.drawn).toBeGreaterThan(0);
    expect(s.drawn).toBeLessThan(0.2);
    expect(s.lit.at(-1)).toBe(false);
    // Past the end: fully drawn, every dot lit.
    await page.locator("#experience ol[data-timeline]").evaluate((ol) => window.scrollTo(0, ol.getBoundingClientRect().bottom + scrollY));
    await expect.poll(async () => (await state()).lit.every(Boolean), { timeout: 10_000 }).toBe(true);
    expect((await state()).drawn).toBeCloseTo(1, 3);
    // Back up, the list's top below the reading line again: it undraws.
    await timelineTopAbove(page, -100);
    await expect.poll(async () => (await state()).lit.some(Boolean), { timeout: 10_000 }).toBe(false);
    s = await state();
    expect(s.drawn).toBe(0);
  });

  test("a section title's italic words get one sweep after the decode", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const h2 = page.locator("#experience-title");
    // During the sweep the moving gradient paints the italic (its own text fill is transparent); after it, its colour.
    const stop = await startSampler(page, "#experience-title", `(el) => getComputedStyle(el.querySelector("em")).webkitTextFillColor === "rgba(0, 0, 0, 0)"`);
    await centre(h2);
    await expect
      .poll(
        async () => {
          const s = await samplesSoFar<boolean>(page);
          return s.some(Boolean) && s.at(-1) === false;
        },
        { timeout: 10_000 },
      )
      .toBe(true);
    await stop();
    await expect(h2).toHaveText("Experience, with the numbers.");
    const em = await h2.locator("em").evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).webkitTextFillColor]);
    expect(em[1]).toBe(em[0]);
  });

  test("a run tile lifts and tilts at most 4 degrees toward a fine pointer, then settles flat", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const tile = page.locator(".tile").first();
    await centre(tile);
    await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).opacity), { timeout: 10_000 }).toBe("1");
    await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).transform), { timeout: 10_000 }).toBe("none");
    const box = (await tile.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width - 4, box.y + 4, { steps: 6 });
    // The tile's rendered pose. Its transform is a perspective, then rotateX(a), then rotateY(b); the perspective leaves
    // the 3x3 rotation part as it is, where m23 = sin a and m31 = sin b.
    const pose = () =>
      tile.evaluate((el) => {
        const cs = getComputedStyle(el);
        const m = new DOMMatrix(cs.transform === "none" ? undefined : cs.transform);
        const deg = (v: number) => (Math.asin(Math.max(-1, Math.min(1, v))) * 180) / Math.PI;
        return { rx: deg(m.m23), ry: deg(m.m31), translate: cs.translate };
      });
    // The top right corner comes forward: the top edge (rotateX < 0) and the right edge (rotateY < 0); lifted 4 px.
    await expect
      .poll(
        async () => {
          const q = await pose();
          return q.rx < -1 && q.ry < -1 && q.translate === "0px -4px";
        },
        { timeout: 10_000 },
      )
      .toBe(true);
    await page.waitForTimeout(400); // eased all the way in
    const p = await pose();
    expect(p.rx).toBeLessThan(-1);
    expect(p.ry).toBeLessThan(-1);
    expect(Math.hypot(p.rx, p.ry)).toBeLessThanOrEqual(4);
    // The border ring is on.
    expect(await tile.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
    await page.mouse.move(5, 5);
    await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).transform), { timeout: 10_000 }).toBe("none");
    await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).translate), { timeout: 10_000 }).toMatch(/^(none|0px)$/);
    await expect.poll(() => tile.evaluate((el) => getComputedStyle(el, "::after").opacity), { timeout: 10_000 }).toBe("0");
  });
});
