// The first screen, drawn from a changed copy of the resume. What a visitor sees is checked in the browser tests.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { parseHTML } from "linkedom";
import { expect, it, vi } from "vitest";
import Hero from "../../src/components/Hero.astro";
import type { Resume } from "../../src/lib/schema.ts";

const change = vi.hoisted(() => ({ now: (r: any) => r }));
vi.mock("../../src/lib/content.ts", async (real) => {
  const content = await real<typeof import("../../src/lib/content.ts")>();
  return { ...content, loadResume: () => change.now(structuredClone(content.loadResume())) };
});

const draw = async (by: (r: Resume) => void) => {
  change.now = (r: Resume) => (by(r), r);
  const html = await (await AstroContainer.create()).renderToString(Hero);
  const { document } = parseHTML(html);
  return { text: document.querySelector(".lede")!.textContent!.replace(/\s+/g, " ").trim(), roles: [...document.querySelectorAll('a[href="#contact"]')].map((a) => a.textContent) };
};

it("offers work only while the resume says I am open to roles", async () => {
  expect((await draw((r) => (r.openToRoles = true))).roles).toEqual(["Open to AI research engineer roles."]);
  expect((await draw((r) => (r.openToRoles = false))).roles).toEqual([]);
});

it("takes the employer, the month and the place from the resume", async () => {
  expect((await draw(() => {})).text).toMatch(/ At Ethara AI since February 2024, in Gurugram, India\.$/);
  expect((await draw((r) => (r.company = { ...r.company, name: "Example", start: "2025-11" }, r.location = "Pune, India"))).text).toMatch(/ At Example since November 2025, in Pune, India\.$/);
});
