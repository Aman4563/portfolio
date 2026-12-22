import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { stackKey } from "../../src/visual/graph-model";

// The hero's run graph (src/components/RunGraph.astro, src/visual/run-graph.ts), checked against the data files.
const repos = (JSON.parse(readFileSync("content/repos.json", "utf8")) as { repos: { name: string; stack: string[]; topic: string }[] }).repos;
const gh = JSON.parse(readFileSync("data/github.json", "utf8")) as {
  login: string;
  repos: Record<string, { commitsTotal: number; mergedPrs: number }>;
  externalPrs: { repo: string; number: number; url: string; additions: number; deletions: number }[];
};
const extRepos = [...new Set(gh.externalPrs.map((p) => p.repo))];
const sharedPairs = repos.flatMap((a, i) =>
  repos
    .slice(i + 1)
    .filter((b) => a.topic === b.topic || a.stack.some((t) => b.stack.map(stackKey).includes(stackKey(t))))
    .map((b) => [a.name, b.name] as const),
);
const fmt = (n: number) => n.toLocaleString("en-US");

const graph = (page: Page) => page.locator(".hero [data-graph]");
const svg = (page: Page) => page.locator(".hero .rg-svg:visible");
const node = (page: Page, id: string) => svg(page).locator(`[data-node="${id}"]`);
/** The visible pulse overlay (pulses draw in their own SVG under the graph). */
const fx = (page: Page) => page.locator(".hero .rg-fx:visible");
const readout = (page: Page) => page.locator(".hero [data-graph-read] .rg-panel:not([hidden])");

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
const framesIn = async (page: Page, ms: number) => {
  const start = await page.evaluate(() => (window as unknown as { __raf: number }).__raf);
  await page.waitForTimeout(ms);
  return (await page.evaluate(() => (window as unknown as { __raf: number }).__raf)) - start;
};

test("one node per repo, per upstream repo with a merged PR and the owner, linked where they lead", async ({ page }) => {
  await page.goto("/");
  const nodes = svg(page).locator(".rg-node");
  await expect(nodes).toHaveCount(1 + repos.length + extRepos.length);
  await expect(node(page, "owner")).toHaveAttribute("href", `https://github.com/${gh.login}`);
  for (const r of repos) {
    await expect(node(page, `repo:${r.name}`)).toHaveAttribute("href", "#runs");
    await expect(node(page, `repo:${r.name}`)).toContainText(r.name);
  }
  for (const repo of extRepos) {
    const prs = gh.externalPrs.filter((p) => p.repo === repo);
    const n = node(page, `ext:${repo}`);
    if (prs.length === 1) await expect(n).toHaveAttribute("href", prs[0].url);
    await expect(n).toHaveAttribute("target", "_blank");
    await expect(n).toHaveAttribute("rel", /noopener/);
  }
});

test("edges come only from real relations", async ({ page }) => {
  await page.goto("/");
  await expect(svg(page).locator(".rg-edge.k-owns")).toHaveCount(repos.length);
  await expect(svg(page).locator(".rg-edge.k-merged")).toHaveCount(extRepos.length);
  await expect(svg(page).locator(".rg-edge.k-shares")).toHaveCount(sharedPairs.length);
  // Each shared-stack edge is labelled with what the two repos share.
  await expect(svg(page).locator(".rg-etag")).toHaveText(["FastAPI", "React", "TypeScript"]);
});

test("node size follows real commit counts", async ({ page }) => {
  await page.goto("/");
  const r = async (name: string) => Number(await node(page, `repo:${name}`).locator(".rg-core").getAttribute("r"));
  const sorted = [...repos].sort((a, b) => gh.repos[b.name].commitsTotal - gh.repos[a.name].commitsTotal);
  for (let i = 1; i < sorted.length; i++) expect(await r(sorted[i - 1].name)).toBeGreaterThanOrEqual(await r(sorted[i].name));
  expect(await r(sorted[0].name)).toBeGreaterThan(await r(sorted.at(-1)!.name));
});

test.describe("readout", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("hovering a node shows its real numbers and lights its edges; focus shows the same readout", async ({ page }) => {
    await page.goto("/");
    await expect(graph(page)).toHaveAttribute("data-graph-ready", "");
    await expect(readout(page)).toContainText("Run graph");
    const fin = gh.repos.finresearch;
    const core = (await node(page, "repo:finresearch").locator(".rg-core").boundingBox())!;
    await page.mouse.move(core.x + core.width / 2, core.y + core.height / 2, { steps: 3 });
    await expect(readout(page)).toContainText(`${fmt(fin.commitsTotal)} commits`);
    await expect(readout(page)).toContainText(`${fmt(fin.mergedPrs)} merged PRs`);
    await expect(graph(page)).toHaveAttribute("data-active", "repo:finresearch");
    // Its owner edge and each shared-stack edge it has, nothing else.
    await expect(svg(page).locator(".rg-edge.is-on")).toHaveCount(1 + sharedPairs.filter((p) => p.includes("finresearch")).length);
    const hovered = await readout(page).innerText();
    await page.mouse.move(5, 5);
    await expect(readout(page)).toContainText("Run graph");
    await node(page, "repo:finresearch").focus();
    await expect.poll(() => readout(page).innerText()).toBe(hovered);
    await expect(graph(page)).toHaveAttribute("data-active", "repo:finresearch");
    // The readout is the node's description for assistive tech, too.
    const described = await node(page, "repo:finresearch").getAttribute("aria-describedby");
    await expect(page.locator(`#${described}`)).toContainText(`${fmt(fin.commitsTotal)} commits`);
  });

  test("an upstream node's readout names the merged PR and its real diff size", async ({ page }) => {
    await page.goto("/");
    const pr = gh.externalPrs[0];
    await node(page, `ext:${pr.repo}`).focus();
    await expect(readout(page)).toContainText(`PR #${pr.number} merged`);
    await expect(readout(page)).toContainText(`+${fmt(pr.additions)} −${fmt(pr.deletions)}`);
  });
});

test("Tab reaches every node in order; Enter on a repo scrolls to its run tile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator(".hero .ctas a").last().focus();
  const order: string[] = [];
  for (let i = 0; i < 1 + repos.length + extRepos.length; i++) {
    await page.keyboard.press("Tab");
    order.push((await page.evaluate(() => document.activeElement?.getAttribute("data-node"))) ?? "");
  }
  expect(order).toEqual(["owner", ...repos.map((r) => `repo:${r.name}`), ...extRepos.map((r) => `ext:${r}`)]);
  // A focus ring is drawn around the focused node.
  await node(page, "repo:lumen-ai-notes").focus();
  await expect(node(page, "repo:lumen-ai-notes").locator(".rg-focus")).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  const tile = page.locator('#runs .tile[data-repo="lumen-ai-notes"]');
  await expect(tile).toBeInViewport({ timeout: 4000 });
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest(".tile")?.getAttribute("data-repo"))).toBe("lumen-ai-notes");
});

test("clicking an upstream node opens its merged PR in a new tab", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await context.route("https://github.com/**", (r) => r.fulfill({ body: "ok" }));
  await page.goto("/");
  const pr = gh.externalPrs.find((p) => gh.externalPrs.filter((q) => q.repo === p.repo).length === 1)!;
  const popup = context.waitForEvent("page");
  await node(page, `ext:${pr.repo}`).locator(".rg-hit").click();
  const opened = await popup;
  await opened.waitForLoadState();
  expect(opened.url()).toBe(pr.url);
});

test("animates while on screen, pauses off screen and while the tab is hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(countRaf);
  await page.goto("/");
  await expect(graph(page)).toHaveAttribute("data-graph-ready", "");
  // The page-wide motion layer starts a couple of seconds after the graph; let it, so the counts below are the graph's.
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on", { timeout: 20_000 });
  await expect.poll(() => framesIn(page, 1000), { timeout: 10_000 }).toBeGreaterThan(10);
  // It really moves: a node's position and a pulse change between two moments.
  const owner = node(page, "repo:finresearch");
  const a = await owner.getAttribute("transform");
  await page.waitForTimeout(700);
  expect(await owner.getAttribute("transform")).not.toBe(a);
  await expect.poll(() => fx(page).locator('.rg-pulse[visibility="visible"]').count(), { timeout: 6000 }).toBeGreaterThan(0);
  // Off screen: the loop stops.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1500);
  const stillB = await owner.getAttribute("transform");
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(2);
  expect(await owner.getAttribute("transform")).toBe(stillB);
  // Back on screen, then the tab hidden: stops again.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => framesIn(page, 1000), { timeout: 10_000 }).toBeGreaterThan(10);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

  test("the server frame is the frame: no loop, no pulses, nodes at rest, readouts still work", async ({ page }) => {
    await page.addInitScript(countRaf);
    const res = await page.goto("/");
    const html = await res!.text();
    await expect(graph(page)).toHaveAttribute("data-graph-ready", "");
    await page.waitForTimeout(1200);
    expect(await framesIn(page, 1000)).toBe(0);
    await expect(fx(page).locator('.rg-pulse[visibility="visible"]')).toHaveCount(0);
    const served = html.match(/data-node="repo:finresearch"[^>]*transform="([^"]+)"/)![1];
    expect(await node(page, "repo:finresearch").getAttribute("transform")).toBe(served);
    await node(page, "repo:finresearch").focus();
    await expect(readout(page)).toContainText(`${fmt(gh.repos.finresearch.commitsTotal)} commits`);
  });
});

test("turning on reduced motion mid-session stops every loop within a frame and returns the graph to rest", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(countRaf);
  const res = await page.goto("/");
  const served = (await res!.text()).match(/data-node="repo:finresearch"[^>]*transform="([^"]+)"/)![1];
  await expect.poll(() => framesIn(page, 1000), { timeout: 10_000 }).toBeGreaterThan(10);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Within one frame: by the next animation frame nothing is scheduled any more.
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
  expect(await framesIn(page, 1000)).toBeLessThanOrEqual(1);
  expect(await node(page, "repo:finresearch").getAttribute("transform")).toBe(served);
  await expect(fx(page).locator('.rg-pulse[visibility="visible"]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => framesIn(page, 500), { timeout: 10_000 }).toBeGreaterThan(5);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a compact graph sits under the buttons, inside the page width, without covering the headline", async ({ page }) => {
    await page.goto("/");
    const g = page.locator(".hero .rg-svg.rg-mobile");
    await expect(g).toBeVisible();
    await expect(page.locator(".hero .rg-svg.rg-desktop")).toBeHidden();
    const [ctas, box, h1, contact] = await Promise.all(
      [".hero .ctas", ".hero .rg-svg.rg-mobile", ".hero h1", ".hero .contact"].map(async (s) => (await page.locator(s).boundingBox())!),
    );
    expect(box.y).toBeGreaterThanOrEqual(ctas.y + ctas.height);
    expect(box.y).toBeGreaterThan(h1.y + h1.height);
    expect(contact.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("the first tap on a node shows its readout, a second tap follows it", async ({ page }) => {
    await page.goto("/");
    await page.locator(".hero .rg-svg.rg-mobile").scrollIntoViewIfNeeded();
    await expect(graph(page)).toHaveAttribute("data-graph-ready", "");
    const before = await page.locator(".hero").boundingBox();
    const core = (await node(page, "repo:finresearch").locator(".rg-core").boundingBox())!;
    await page.touchscreen.tap(core.x + core.width / 2, core.y + core.height / 2);
    await expect(readout(page)).toContainText(`${fmt(gh.repos.finresearch.commitsTotal)} commits`);
    // The readout has a fixed height: showing it moved nothing.
    expect(await page.locator(".hero").boundingBox()).toEqual(before);
    const core2 = (await node(page, "repo:finresearch").locator(".rg-core").boundingBox())!;
    await page.touchscreen.tap(core2.x + core2.width / 2, core2.y + core2.height / 2);
    await expect(page.locator('#runs .tile[data-repo="finresearch"]')).toBeInViewport({ timeout: 4000 });
  });
});

test("without JavaScript the graph and its links are served complete", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 }, baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(svg(page).locator(".rg-node")).toHaveCount(1 + repos.length + extRepos.length);
  await expect(svg(page).locator(".rg-edge")).toHaveCount(repos.length + extRepos.length + sharedPairs.length);
  await expect(node(page, "repo:finresearch")).toBeVisible();
  await expect(readout(page)).toContainText("Run graph");
  await ctx.close();
});

test.describe("forced colors", () => {
  test.use({ forcedColors: "active", viewport: { width: 1440, height: 900 } });
  test("edges, nodes and labels stay drawn in system colours", async ({ page }) => {
    await page.goto("/");
    const edge = svg(page).locator(".rg-edge").first();
    expect(await edge.evaluate((el) => getComputedStyle(el).stroke)).not.toMatch(/^url|none|rgba\(0, 0, 0, 0\)/);
    expect(await svg(page).locator(".rg-l1").first().evaluate((el) => getComputedStyle(el).fill)).not.toBe("rgba(0, 0, 0, 0)");
  });
});

test("print shows content, not the graph", async ({ page }) => {
  await page.goto("/");
  await page.emulateMedia({ media: "print" });
  await expect(graph(page)).toBeHidden();
  await expect(page.locator("h1")).toBeVisible();
});

test("the graph passes axe in both themes, hovered and at rest", async ({ page }) => {
  test.setTimeout(60_000); // two page loads and four scans
  for (const theme of ["dark", "light"]) {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const scan = async () => (await new AxeBuilder({ page }).include(".hero [data-graph]").analyze()).violations.map((v) => v.id);
    expect(await scan()).toEqual([]);
    await node(page, "repo:finresearch").focus();
    expect(await scan()).toEqual([]);
  }
});
