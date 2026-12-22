import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLive, parseLive } from "../../src/lib/live.ts";
import { wordHash } from "../../src/lib/snapshot.ts";
import { issue, reply, sample } from "./sample.ts";

afterEach(() => vi.unstubAllGlobals());
const calls: string[] = [];
/** Answers the search with these items, and every repository with this many stars. */
function api(items: unknown[], stars: unknown = 4321, search: object = {}) {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return url.includes("/search/") ? reply({ total_count: items.length, items, ...search }) : reply({ stargazers_count: stars });
  });
}
const none = new Set<number>();
const known = issue("one/app", 7, "Fix the parser");

describe("fetchLive", () => {
  it("returns stars and a newly merged fix, with links built here", async () => {
    api([issue("a/b", 9, "<img src=x onerror=alert(1)> new fix"), known]);
    const r = await fetchLive(sample(), none);
    expect(r?.stars).toEqual({ "a/b": 4321, "one/app": 4321 });
    expect(r?.merged[0]).toEqual({ r: "a/b", n: 9, d: "2026-09-02", t: "<img src=x onerror=alert(1)> new fix", u: "https://github.com/a/b/pull/9" });
  });
  it("asks only the public GitHub API", async () => {
    api([known]);
    await fetchLive(sample(), none);
    expect(calls.every((u) => u.startsWith("https://api.github.com/"))).toBe(true);
  });
  it("leaves out a fix whose title or repository has a word the page does not use", async () => {
    api([issue("a/b", 9, "Support Secretword models"), issue("secretword/x", 2, "Fix"), known]);
    const r = await fetchLive(sample(), new Set([wordHash("secretword")]));
    expect(r?.merged.map((m) => m.r)).toEqual(["one/app"]);
  });
  it.each<[string, () => void]>([
    ["the API limit is reached", () => vi.stubGlobal("fetch", async () => reply({ message: "rate limit" }, 403))],
    ["the network is down", () => vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")))],
    ["the answer is not JSON", () => vi.stubGlobal("fetch", async () => reply("<html>"))],
    ["the answer has no items", () => vi.stubGlobal("fetch", async () => reply({}))],
    ["the search is incomplete", () => api([known], 5, { incomplete_results: true })],
    ["stars are not a number", () => api([known], "many")],
    ["fewer fixes come back than the page shows", () => api([])],
    ["items are junk", () => api([null, 5, {}])],
  ])("gives nothing when %s", async (_, set) => {
    set();
    expect(await fetchLive(sample(), none)).toBeNull();
  });
  it("asks for at most 12 repositories", async () => {
    api([known, ...Array.from({ length: 30 }, (_, i) => issue(`o/r${i}`, 1, "Fix"))]);
    const r = await fetchLive(sample(), none);
    expect(calls).toHaveLength(13);
    expect(r?.merged).toHaveLength(12);
  });
});

describe("parseLive, on what session storage holds", () => {
  const good = { at: 1, merged: sample().merged, stars: sample().stars };
  it("accepts what fetchLive saved", () => expect(parseLive(good, sample())).toEqual(good));
  it.each([null, "x", {}, { ...good, at: "1" }, { ...good, at: Date.now() + 1e9 }, { ...good, merged: [{}] }, { ...good, stars: { "one/app": "<b>" } }])(
    "refuses %j",
    (v) => expect(parseLive(v, sample())).toBeNull(),
  );
});
