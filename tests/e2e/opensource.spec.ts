import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { isCopySafe } from "../../src/lib/copy";

const snap = JSON.parse(readFileSync("data/github.json", "utf8"));
const policy = JSON.parse(readFileSync("content/policy.json", "utf8"));
const merged = snap.externalPrs.filter((p: { title: string }) => isCopySafe(p.title, policy));
const open = snap.openExternalPrs.filter((p: { title: string }) => isCopySafe(p.title, policy));

test("merged PR rows match the snapshot and link to the PR", async ({ page }) => {
  await page.goto("/");
  const rows = page.locator("#open-source tbody tr");
  await expect(rows).toHaveCount(merged.length);
  const row = page.locator("#open-source tbody tr", { hasText: "chunkhound/chunkhound" });
  await expect(row.getByRole("link").first()).toHaveAttribute("href", /\/pull\/707$/);
  await expect(row.getByRole("link").first()).toHaveAttribute("rel", "noopener noreferrer");
  await expect(row).toContainText("21 Dec 2026");
  await expect(row.locator(".add")).toHaveText("+226");
  await expect(row.locator(".del")).toHaveText("−3");
  await expect(row).toContainText("226 additions, 3 deletions");
});

test("details lists the open PRs and is collapsed", async ({ page }) => {
  await page.goto("/");
  const d = page.locator("#open-source details");
  await expect(d).not.toHaveAttribute("open", "");
  await expect(d.locator("summary")).toHaveText(`${open.length} more in review`);
  await expect(d.locator("li")).toHaveCount(open.length);
});

test("heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#open-source h2")).toHaveText("Merged into other people's code.");
});
