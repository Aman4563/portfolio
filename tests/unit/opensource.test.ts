import { describe, expect, it } from "vitest";
import { safeOpenSource } from "../../src/lib/opensource";
import type { Policy } from "../../src/lib/schema";

const policy = { source: "t", login: "Aman4563", neverShow: [], excludeOwners: [], bannedWords: ["Claude", "GPT"] } as Policy;
const merged = (title: string, n: number) => ({ repo: "o/r", number: n, title, url: `https://github.com/o/r/pull/${n}`, mergedAt: "2026-01-01T00:00:00Z", additions: 1, deletions: 1 });
const open = (title: string, n: number) => ({ repo: "o/r", number: n, title, url: `https://github.com/o/r/pull/${n}`, createdAt: "2026-01-01T00:00:00Z" });

describe("safeOpenSource", () => {
  it("drops merged and open PRs whose title has a banned word", () => {
    const r = safeOpenSource(
      { externalPrs: [merged("fix parser", 1), merged("Add Claude support", 2)], openExternalPrs: [open("gpt tweaks", 3), open("docs", 4)] },
      policy,
    );
    expect(r.merged.map((p) => p.number)).toEqual([1]);
    expect(r.open.map((p) => p.number)).toEqual([4]);
  });
});
