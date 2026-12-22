import { describe, expect, it, vi } from "vitest";
import Hero from "../../src/components/Hero.astro";
import { formatDate } from "../../src/lib/time";
import { renderDoc } from "./render";

const commit = (sha: string, message: string, date: string) => ({
  repo: "portfolio",
  sha: sha.repeat(40).slice(0, 40),
  message,
  date,
  url: `https://github.com/Aman4563/portfolio/commit/${sha}`,
});

// Synthetic snapshot commits, for this render only: a merge commit is the newest.
vi.mock("../../src/lib/content.ts", async (orig) => {
  const real: any = await orig();
  return {
    ...real,
    loadGithub: () => ({
      ...real.loadGithub(),
      commits: [
        commit("a", "Merge pull request #1 from Aman4563/release-1", "2026-12-21T12:00:00Z"),
        commit("b", "Merge branch 'main' into release-1", "2026-12-21T11:00:00Z"),
        commit("c", "Tighten the grader timeouts", "2026-12-21T10:00:00Z"),
      ],
    }),
  };
});

describe("hero now line (server render)", () => {
  it("skips merge commits, like the feed", async () => {
    const line = (await renderDoc(Hero)).querySelector(".now-line")!;
    expect(line.querySelector(".sr-only")?.textContent).toContain("portfolio: Tighten the grader timeouts");
    expect(line.textContent).not.toContain("Merge");
  });

  it("renders an absolute date in a <time datetime>, never a relative time that goes stale", async () => {
    const line = (await renderDoc(Hero)).querySelector(".now-line")!;
    const time = line.querySelector(".sr-only time");
    // React writes dateTime; browsers lowercase attribute names, linkedom keeps them as written.
    expect(time?.getAttribute("datetime") ?? time?.getAttribute("dateTime")).toBe("2026-12-21T10:00:00Z");
    expect(time?.textContent).toBe(formatDate("2026-12-21T10:00:00Z"));
    expect(line.textContent).not.toMatch(/ago|just now/);
  });
});
