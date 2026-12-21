import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLiveCommits } from "../../src/lib/live";
import { loadPolicy } from "../../src/lib/content";

const policy = loadPolicy().bannedWords;

const raw = (sha: string, message: string, date: string) => ({
  sha,
  commit: { message, author: { date } },
  html_url: `https://github.com/Aman4563/x/commit/${sha}`,
});

function stub(byRepo: Record<string, { status: number; body: unknown }>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    calls.push(String(input));
    const m = /\/repos\/Aman4563\/([^/]+)\/commits/.exec(String(input));
    const r = byRepo[m?.[1] ?? ""] ?? { status: 404, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchLiveCommits", () => {
  it("returns null on 403", async () => {
    stub({ a: { status: 403, body: { message: "rate limit exceeded" } } });
    expect(await fetchLiveCommits(["a"], "Aman4563", policy)).toBeNull();
  });

  it("merges and sorts across repos, querying only the given repos", async () => {
    const calls = stub({
      a: { status: 200, body: [raw("a1", "Older in a", "2026-12-20T10:00:00Z")] },
      b: { status: 200, body: [raw("b1", "Newest in b", "2026-12-21T10:00:00Z"), raw("b2", "Middle in b", "2026-12-20T20:00:00Z")] },
    });
    const out = await fetchLiveCommits(["a", "b"], "Aman4563", policy);
    expect(out?.map((c) => c.sha)).toEqual(["b1", "b2", "a1"]);
    expect(out?.[0]).toMatchObject({ repo: "b", message: "Newest in b", date: "2026-12-21T10:00:00Z" });
    expect(calls).toEqual([
      "https://api.github.com/repos/Aman4563/a/commits?author=Aman4563&per_page=5",
      "https://api.github.com/repos/Aman4563/b/commits?author=Aman4563&per_page=5",
    ]);
  });

  it("drops unsafe messages and truncates long ones", async () => {
    stub({
      a: {
        status: 200,
        body: [
          raw("s1", "Port the harness to Claude", "2026-12-21T10:00:00Z"),
          raw("s2", "x".repeat(300) + "\n\nbody", "2026-12-21T09:00:00Z"),
        ],
      },
    });
    const out = await fetchLiveCommits(["a"], "Aman4563", policy);
    expect(out?.map((c) => c.sha)).toEqual(["s2"]);
    expect(out?.[0].message?.length).toBe(120);
  });

  it("returns null when the request fails", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("network");
    });
    expect(await fetchLiveCommits(["a"], "Aman4563", policy)).toBeNull();
  });
});
