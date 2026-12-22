import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const repos = JSON.parse(readFileSync("content/repos.json", "utf8")).repos as {
  name: string;
  title: string;
  live?: { url: string };
}[];
const snapshot = JSON.parse(readFileSync("data/github.json", "utf8"));

test("four tiles in repos.json order", async ({ page }) => {
  await page.goto("/");
  const tiles = page.locator("#runs .tile");
  await expect(tiles).toHaveCount(4);
  await expect(tiles.locator("h3")).toHaveText(repos.map((r) => r.title));
  await expect(page.locator("#runs h2")).toHaveText("Shipped and measured.");
});

test("only Lumen and the portfolio have a Live demo link", async ({ page }) => {
  await page.goto("/");
  const demos = page.locator("#runs .tile").getByRole("link", { name: "Live demo" });
  await expect(demos).toHaveCount(2);
  const lumen = page.locator("#runs .tile", { hasText: "Lumen AI Notes" });
  await expect(lumen.getByRole("link", { name: "Live demo" })).toHaveAttribute("href", "https://lumen-ai-notes-ashy.vercel.app");
  await expect(lumen.getByRole("link", { name: "Live demo" })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.locator("#runs .tile", { hasText: "This portfolio" }).getByRole("link", { name: "Live demo" })).toHaveCount(1);
  for (const t of ["finresearch", "Multi-modal chatbot"])
    await expect(page.locator("#runs .tile", { hasText: t }).getByRole("link", { name: "Live demo" })).toHaveCount(0);
  await expect(page.locator("#runs .tile").getByRole("link", { name: "Code" })).toHaveCount(4);
});

test("finresearch tile shows its real merged-PR count", async ({ page }) => {
  await page.goto("/");
  const tile = page.locator("#runs .tile", { hasText: "finresearch" }).first();
  const text = (await tile.locator(".m-prs").innerText()).replace(/,/g, "");
  // The owner's own merged PRs (search author:Aman4563): 252 when this was written, and it only grows.
  expect(Number(text.match(/\d+/)![0])).toBeGreaterThanOrEqual(252);
  expect(Number(text.match(/\d+/)![0])).toBe(snapshot.repos.finresearch.mergedPrs);
});

test("metrics are omitted when the snapshot has none", async ({ page }) => {
  await page.goto("/");
  for (const r of repos) {
    const tile = page.locator(`#runs .tile[data-repo="${r.name}"]`);
    const ci = snapshot.repos[r.name]?.ci;
    await expect(tile.locator(".m-ci")).toHaveCount(ci ? 1 : 0);
    if (ci) await expect(tile.locator(".m-ci")).toContainText(ci.conclusion);
    const rel = snapshot.repos[r.name]?.releases.latest;
    await expect(tile.locator(".m-release")).toHaveCount(rel ? 1 : 0);
  }
  await expect(page.locator('#runs .tile[data-repo="chatbot"] .m-ci')).toHaveCount(snapshot.repos.chatbot.ci ? 1 : 0);
});

test("the table lists every repo without JavaScript", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("http://localhost:4321/");
  await expect(page.locator("#runs table tbody tr")).toHaveCount(4);
  await ctx.close();
});

test("the Live filter leaves 2 rows and announces the count", async ({ page }) => {
  await page.goto("/");
  // client:visible: the island hydrates once on screen, and its tabs stay hidden (out of the role tree) until then.
  await page.locator("#runs .repo-index").scrollIntoViewIfNeeded();
  await page.locator("#runs astro-island:not([ssr])").waitFor({ state: "attached" }); // hydrated
  const tablist = page.locator("#runs").getByRole("tablist");
  const live = tablist.getByRole("tab", { name: "Live", exact: true });
  await expect(tablist.getByRole("tab")).toHaveText(["All", "Agentic AI", "Local-first AI", "GenAI", "Web", "Live", "GitHub only"]);
  await live.click();
  await expect(live).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#runs tbody tr:not([hidden])")).toHaveCount(2);
  await expect(page.locator("#runs [data-repo-count]")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("#runs [data-repo-count]")).toContainText("2 of 4");
  await tablist.getByRole("tab", { name: "GitHub only" }).click();
  await expect(page.locator("#runs tbody tr:not([hidden])")).toHaveCount(2);
  await tablist.getByRole("tab", { name: "All", exact: true }).click();
  await expect(page.locator("#runs tbody tr:not([hidden])")).toHaveCount(4);
});

test("filter tabs support arrow keys", async ({ page }) => {
  await page.goto("/");
  // client:visible: the island hydrates once on screen, and its tabs stay hidden (out of the role tree) until then.
  await page.locator("#runs .repo-index").scrollIntoViewIfNeeded();
  await page.locator("#runs astro-island:not([ssr])").waitFor({ state: "attached" }); // hydrated
  const tablist = page.locator("#runs").getByRole("tablist");
  const all = tablist.getByRole("tab", { name: "All", exact: true });
  await expect(all).toHaveAttribute("tabindex", "0");
  await all.focus();
  await page.keyboard.press("ArrowRight");
  await expect(tablist.getByRole("tab", { name: "Agentic AI" })).toBeFocused();
  await expect(tablist.getByRole("tab", { name: "Agentic AI" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#runs tbody tr:not([hidden])")).toHaveCount(1);
  await page.keyboard.press("End");
  await expect(tablist.getByRole("tab", { name: "GitHub only" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(all).toBeFocused();
});

test("runs section numerics carry provenance and no horizontal scroll at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  const bad = await page.locator("#runs").evaluate((root) => {
    const out: string[] = [];
    for (const el of root.querySelectorAll("*:not(script):not(style)")) {
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("");
      if (/\d/.test(own) && !el.closest("[data-src]")) out.push(el.outerHTML.slice(0, 80));
    }
    return out;
  });
  expect(bad).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});
