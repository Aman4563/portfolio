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
  await tile.scrollIntoViewIfNeeded();
  await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).opacity), { timeout: 3000 }).toBe("1");
  await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).transform), { timeout: 3000 }).toBe("none");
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
  expect(await page.locator(".tile").evaluateAll((ts) => ts.filter((t) => (t as HTMLElement).style.transform !== "").length)).toBe(0);
  await expect(page.locator('.stats [data-count="98"]')).toHaveText("98%");
});

test("switching reduced motion on stops the ripple, the bar and the timeline mid-flight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await motionReady(page);
  await page.locator("#activity .heatmap").scrollIntoViewIfNeeded();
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

test.describe("section motion", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("tiles, rows and chips reveal staggered in reading order, then settle", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    // Start states: rising and blurred tiles, rows sliding from the left, chips.
    const tile = page.locator(".tiles > *").first();
    expect(await tile.evaluate((el) => [el.className.includes("rv"), getComputedStyle(el).filter])).toEqual([true, "blur(6px)"]);
    const row = page.locator('#open-source tbody[data-reveal="slide"] > tr').first();
    expect(await row.evaluate((el) => el.classList.contains("rv-slide") && getComputedStyle(el).transform)).toMatch(/^matrix\(1, 0, 0, 1, -28, 0\)$/);
    // Chips in a group enter one after another, 60 ms apart.
    const chips = page.locator('#experience .chips[data-reveal="chip"]').first().locator(":scope > li");
    await chips.first().scrollIntoViewIfNeeded();
    const delays = () => chips.evaluateAll((els) => els.slice(0, 4).map((e) => (e as HTMLElement).style.getPropertyValue("--rv-delay")));
    await expect.poll(delays).toEqual(["0ms", "60ms", "120ms", "180ms"]);
    // Everything settles back to the plain server markup.
    await expect.poll(() => chips.evaluateAll((els) => els.filter((e) => e.classList.contains("rv")).length), { timeout: 4000 }).toBe(0);
    await row.scrollIntoViewIfNeeded();
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).transform), { timeout: 3000 }).toBe("none");
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).filter), { timeout: 3000 }).toBe("none");
  });

  test("the heatmap ripples in week by week, oldest first", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const map = page.locator("#activity svg[data-ripple]");
    await expect(map).toHaveClass(/rp-wait/);
    expect(await map.locator(".hm-cell").first().evaluate((c) => getComputedStyle(c).opacity)).toBe("0");
    // Watch three squares (the oldest week, a middle one, the latest) on every frame until the ripple is over, noting
    // when each first shows; and in how many frames squares start, and the most that start in any one frame.
    await map.evaluate((svg) => {
      const cells = [...svg.querySelectorAll<SVGRectElement>("rect.hm-cell")];
      const pick = [cells[0], cells[Math.floor(cells.length / 2)], cells[cells.length - 1]];
      const w = window as unknown as { __rp: { seen: number[]; peak: number; frames: number; done: boolean } };
      w.__rp = { seen: [-1, -1, -1], peak: 0, frames: 0, done: false };
      let count = 0;
      const tick = (now: number) => {
        pick.forEach((c, i) => {
          if (w.__rp.seen[i] < 0 && Number(getComputedStyle(c).opacity) > 0.5) w.__rp.seen[i] = now;
        });
        const n = svg.getAnimations({ subtree: true }).length;
        w.__rp.peak = Math.max(w.__rp.peak, n - count);
        if (n > count) w.__rp.frames += 1;
        count = n;
        if (svg.classList.contains("rp-wait") || svg.getAnimations({ subtree: true }).length) requestAnimationFrame(tick);
        else w.__rp.done = true;
      };
      requestAnimationFrame(tick);
    });
    await map.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __rp: { done: boolean } }).__rp.done), { timeout: 8000 }).toBe(true);
    const rp = await page.evaluate(() => (window as unknown as { __rp: { seen: number[]; peak: number; frames: number } }).__rp);
    const [oldest, middle, latest] = rp.seen;
    expect(oldest).toBeGreaterThan(0);
    expect(middle).toBeGreaterThan(oldest);
    expect(latest).toBeGreaterThan(middle);
    // Started a week or a few at a time as their turns come (a slow frame starts every week that came due during it),
    // never the whole year in one frame.
    expect(rp.frames).toBeGreaterThanOrEqual(4);
    expect(rp.peak).toBeLessThan(365 / 2);
    // Then it is the server heatmap again: no wait class, no animations, every square shown.
    await expect(map).not.toHaveClass(/rp-(wait|live)/);
    expect(await map.locator(".hm-cell").evaluateAll((cs) => cs.filter((c) => getComputedStyle(c).opacity !== "1").length)).toBe(0);
  });

  test("the language bar grows in as one sweep", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const bar = page.locator("#activity [data-grow]");
    await expect(bar).toHaveClass(/gr-wait/);
    await bar.scrollIntoViewIfNeeded();
    await expect(bar).not.toHaveClass(/gr-wait/);
    const plan = await bar.evaluate((b) =>
      [...b.children].map((s) => {
        const t = s.getAnimations()[0]?.effect?.getTiming();
        return { delay: Number(t?.delay ?? -1), duration: Number(t?.duration ?? -1) };
      }),
    );
    expect(plan[0].delay).toBe(0);
    for (let i = 1; i < plan.length; i++) expect(plan[i].delay).toBeCloseTo(plan[i - 1].delay + plan[i - 1].duration, 0);
    await expect.poll(() => bar.evaluate((b) => b.getAnimations({ subtree: true }).length), { timeout: 8000 }).toBe(0);
    expect(await bar.locator(".seg").evaluateAll((ss) => ss.filter((s) => getComputedStyle(s).transform !== "none").length)).toBe(0);
  });

  test("the experience line draws with the scroll and lights each dot it passes", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const list = page.locator("#experience ol[data-timeline]");
    await expect(list).toHaveClass(/tl-live/);
    const state = () =>
      list.evaluate((ol) => ({
        p: Number(getComputedStyle(ol).getPropertyValue("--tl-p")),
        lit: [...ol.children].map((li) => li.classList.contains("tl-lit")),
      }));
    // Put the list's top just above the reading line (62% down): drawn a little, first dot lit, last one not.
    const scrollListTo = (y: number) =>
      list.evaluate((ol, y) => window.scrollTo(0, ol.getBoundingClientRect().top + window.scrollY - y), y);
    await scrollListTo(720 * 0.62 - 40);
    await expect.poll(async () => (await state()).p).toBeGreaterThan(0);
    let s = await state();
    expect(s.p).toBeLessThan(0.2);
    expect(s.lit[0]).toBe(true);
    expect(s.lit.at(-1)).toBe(false);
    // Past the end: fully drawn, every dot lit.
    await list.evaluate((ol) => window.scrollTo(0, ol.getBoundingClientRect().bottom + window.scrollY));
    await expect.poll(async () => (await state()).p).toBe(1);
    expect((await state()).lit.every(Boolean)).toBe(true);
    // Back up, the list's top below the reading line again: it undraws.
    await scrollListTo(700);
    await expect.poll(async () => (await state()).p).toBe(0);
    s = await state();
    expect(s.lit.some(Boolean)).toBe(false);
  });

  test("a section title's italic words get one sweep after the decode", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const h2 = page.locator("#experience-title");
    const stop = await startSampler(page, "#experience-title", `(el) => el.classList.contains("em-sweep")`);
    await h2.scrollIntoViewIfNeeded();
    await page.waitForTimeout(2600);
    const samples = await stop<boolean>();
    expect(samples.some(Boolean)).toBe(true);
    expect(samples.at(-1)).toBe(false);
    // Back to the plain heading: the italic is painted in its own colour again, its text untouched.
    await expect(h2).toHaveText("Experience, with the numbers.");
    const em = await h2.locator("em").evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).webkitTextFillColor]);
    expect(em[1]).toBe(em[0]);
  });

  test("a run tile lifts and tilts at most 4 degrees toward a fine pointer, then settles flat", async ({ page }) => {
    await page.goto("/");
    await motionReady(page);
    const tile = page.locator(".tile").first();
    await tile.scrollIntoViewIfNeeded();
    await expect.poll(() => tile.evaluate((el) => el.classList.contains("rv")), { timeout: 3000 }).toBe(false);
    const box = (await tile.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width - 4, box.y + 4, { steps: 6 });
    await page.waitForTimeout(600);
    const pose = () =>
      tile.evaluate((el) => {
        const m = /rotateX\((-?[\d.]+)deg\) rotateY\((-?[\d.]+)deg\)/.exec(el.style.transform);
        return { rx: m ? Number(m[1]) : 0, ry: m ? Number(m[2]) : 0, translate: getComputedStyle(el).translate, lit: el.classList.contains("is-lit") };
      });
    const p = await pose();
    expect(p.lit).toBe(true);
    expect(p.translate).toBe("0px -4px");
    // The top right corner comes forward: the top edge (rotateX < 0) and the right edge (rotateY < 0).
    expect(p.rx).toBeLessThan(-1);
    expect(p.ry).toBeLessThan(-1);
    expect(Math.hypot(p.rx, p.ry)).toBeLessThanOrEqual(4);
    // The border ring is on.
    expect(await tile.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
    await page.mouse.move(5, 5);
    await expect.poll(() => tile.evaluate((el) => el.style.transform), { timeout: 2000 }).toBe("");
    await expect.poll(() => tile.evaluate((el) => getComputedStyle(el).translate), { timeout: 2000 }).toMatch(/^(none|0px)$/);
  });
});
