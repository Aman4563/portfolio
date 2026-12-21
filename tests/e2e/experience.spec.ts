import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { isCopySafe } from "../../src/lib/copy";

const snap = JSON.parse(readFileSync("data/github.json", "utf8"));
const policy = JSON.parse(readFileSync("content/policy.json", "utf8"));
const verified = new Set(
  snap.skillEvidence.filter((e: { verified: boolean }) => e.verified).map((e: { skill: string }) => e.skill),
);

test("role dates and bullet counts", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#experience");
  await expect(s).toContainText("Apr 2025 – present");
  await expect(s).toContainText("Feb 2024 – Mar 2025");
  await expect(s).toContainText("Ethara AI (Green Rider Technology LLP)");
  await expect(s).toContainText("Gurugram");
  await expect(s.locator("ol.timeline > li article")).toHaveCount(2);
  await expect(s.locator("article h3")).toHaveCount(2);
  await expect(s.locator("article").nth(0).locator("li")).toHaveCount(8);
  await expect(s.locator("article").nth(1).locator("li")).toHaveCount(9);
});

test("metric figures are highlighted", async ({ page }) => {
  await page.goto("/");
  const strongs = await page.locator("#experience article strong[data-src=resume]").allTextContents();
  for (const f of ["98%", "over 50%", "$100K", "30%"]) {
    expect(strongs.some((t) => t.includes(f)), f).toBe(true);
  }
  expect(strongs).toHaveLength(4);
});

test("education and certifications", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#experience");
  await expect(s).toContainText("CGPA 8.97/10");
  await expect(s).toContainText("AWS Academy Cloud Foundations");
  await expect(s).toContainText("AWS Academy Cloud Architecting");
  await expect(s.locator(".project")).toHaveCount(3);
});

test("only verified skills link to evidence", async ({ page }) => {
  await page.goto("/");
  const linked = page.locator("#experience .chips a");
  await expect(linked).toHaveCount(verified.size);
  for (const a of await linked.all()) {
    await expect(a).toHaveAttribute("href", /^https:\/\/github\.com\/Aman4563\/[^/]+\/blob\/HEAD\/.+/);
    await expect(a).toHaveAttribute("rel", "noopener noreferrer");
  }
  expect(await page.locator("#experience .chips li").count()).toBeGreaterThan(verified.size);
});

test("no banned names in experience", async ({ page }) => {
  await page.goto("/");
  const text = await page.locator("#experience").innerText();
  expect(isCopySafe(text, policy)).toBe(true);
  const chips = await page.locator("#experience .chips li").allTextContents();
  for (const c of chips) expect(isCopySafe(c, policy)).toBe(true);
});
