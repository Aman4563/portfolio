import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { isCopySafe } from "../../src/lib/copy";
import { formatDate } from "../../src/lib/time";

const snap = JSON.parse(readFileSync("data/github.json", "utf8"));
const policy = JSON.parse(readFileSync("content/policy.json", "utf8"));
const merged = snap.externalPrs.filter((p: { title: string }) => isCopySafe(p.title, policy));
const chunk = snap.externalPrs.find((p: { repo: string }) => p.repo === "chunkhound/chunkhound");
const open = snap.openExternalPrs.filter((p: { title: string }) => isCopySafe(p.title, policy));

test("merged PR rows match the snapshot and link to the PR", async ({ page }) => {
  await page.goto("/");
  const rows = page.locator("#open-source tbody tr");
  await expect(rows).toHaveCount(merged.length);
  const row = page.locator("#open-source tbody tr", { hasText: "chunkhound/chunkhound" });
  await expect(row.getByRole("link").first()).toHaveAttribute("href", /\/pull\/707$/);
  await expect(row.getByRole("link").first()).toHaveAttribute("rel", "noopener noreferrer");
  await expect(row).toContainText(formatDate(chunk.mergedAt));
  await expect(row.locator(".add")).toHaveText(`+${chunk.additions.toLocaleString("en-US")}`);
  await expect(row.locator(".del")).toHaveText(`\u2212${chunk.deletions.toLocaleString("en-US")}`);
  await expect(row).toContainText(`${chunk.additions.toLocaleString("en-US")} additions, ${chunk.deletions.toLocaleString("en-US")} deletions`);
});

test("table has an accessible name", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("table", { name: /merged into other/i })).toHaveCount(1);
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
