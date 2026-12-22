import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import OpenSource from "../../src/components/OpenSource.astro";
import { isCopySafeWith } from "../../src/lib/copy";
import { render, renderDoc } from "./render";

const { bannedWords } = JSON.parse(readFileSync("content/policy.json", "utf8")) as { bannedWords: string[] };
const LONG = "Make the retry budget configurable per provider and document every knob in the operator guide for v2 releases";

// Synthetic external PRs, for these renders only (never on the site): a banned-word owner, and a title over 100 chars.
vi.mock("../../src/lib/content.ts", async (orig) => {
  const real: any = await orig();
  const merged = (repo: string, number: number, title: string) => ({
    repo, number, title, url: `https://github.com/${repo}/pull/${number}`, mergedAt: "2026-12-01T00:00:00Z", additions: 3, deletions: 1,
  });
  const open = (repo: string, number: number, title: string) => ({
    repo, number, title, url: `https://github.com/${repo}/pull/${number}`, createdAt: "2026-12-01T00:00:00Z",
  });
  return {
    ...real,
    loadGithub: () => ({
      ...real.loadGithub(),
      externalPrs: [merged("openai/x", 1, "Fix the parser"), merged("acme/tools", 2, LONG)],
      openExternalPrs: [open("openai/y", 3, "Docs"), open("acme/tools", 4, LONG)],
    }),
  };
});

describe("open source section (page-level render)", () => {
  it("never renders a repo whose name fails the copy filter", async () => {
    const html = await render(OpenSource, { index: 3 });
    expect(html).not.toMatch(/openai/i);
    expect(isCopySafeWith(html, bannedWords)).toBe(true);
    const doc = await renderDoc(OpenSource, { index: 3 });
    expect([...doc.querySelectorAll("#open-source tbody tr")].map((r) => r.querySelector(".os-repo")?.textContent)).toEqual(["acme/tools"]);
    expect(doc.querySelector("#open-source summary")?.textContent).toBe("1 more in review");
  });

  it("cuts PR titles to 100 characters", async () => {
    const doc = await renderDoc(OpenSource, { index: 3 });
    const titles = [...doc.querySelectorAll("#open-source tbody a, #open-source details li a")].map((a) => a.textContent ?? "");
    expect(titles).toHaveLength(2);
    for (const t of titles) {
      expect(t).toHaveLength(100);
      expect(t.endsWith("…")).toBe(true);
      expect(LONG.startsWith(t.slice(0, -1))).toBe(true);
    }
  });
});
