import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchLiveCommits, relativeTime, resetLiveCommits } from "../../src/lib/live";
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

beforeEach(() => resetLiveCommits());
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

describe("relativeTime", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  it("clamps a future timestamp (clock skew) to just now", () => {
    expect(relativeTime("2026-12-21T12:05:00Z", now)).toBe("just now");
    expect(relativeTime("2026-12-23T12:00:00Z", now)).toBe("just now");
  });
  it("still reads past times", () => {
    expect(relativeTime("2026-12-21T11:59:30Z", now)).toBe("just now");
    expect(relativeTime("2026-12-21T09:00:00Z", now)).toBe("3 hours ago");
    expect(relativeTime("2026-12-19T12:00:00Z", now)).toBe("2 days ago");
  });
});

describe("fetchLiveCommits shares one set of calls per page view", () => {
  it("serves concurrent and later callers from the first request", async () => {
    const calls = stub({
      p: { status: 200, body: [raw("p1", "Shared commit in p", "2026-12-21T10:00:00Z")] },
      q: { status: 200, body: [raw("q1", "Shared commit in q", "2026-12-21T09:00:00Z")] },
    });
    // The now line (client:idle) and the push feed (client:visible) ask for the same repos.
    const [a, b] = await Promise.all([
      fetchLiveCommits(["p", "q"], "Aman4563", policy),
      fetchLiveCommits(["p", "q"], "Aman4563", policy),
    ]);
    const later = await fetchLiveCommits(["p", "q"], "Aman4563", policy);
    expect(calls).toHaveLength(2);
    expect(a?.map((c) => c.sha)).toEqual(["p1", "q1"]);
    expect(b).toEqual(a);
    expect(later).toEqual(a);
  });

  it("one caller's abort neither cancels the shared request nor answers the other caller", async () => {
    const calls = stub({ r: { status: 200, body: [raw("r1", "Commit in r", "2026-12-21T10:00:00Z")] } });
    const ctl = new AbortController();
    const first = fetchLiveCommits(["r"], "Aman4563", policy, ctl.signal);
    const second = fetchLiveCommits(["r"], "Aman4563", policy);
    ctl.abort();
    expect(await first).toBeNull();
    expect((await second)?.map((c) => c.sha)).toEqual(["r1"]);
    expect(calls).toHaveLength(1);
  });
});
