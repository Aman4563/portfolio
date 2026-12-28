import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLive, parseLive } from "../../src/lib/live.ts";
import { wordHash } from "../../src/lib/snapshot.ts";
import { issue, reply, sample } from "./sample.ts";

afterEach(() => vi.unstubAllGlobals());
const calls: string[] = [];
/** Answers the search with these items, and every repository with this many stars. */
function api(items: unknown[], stars: unknown = 4321, search: object = {}, repo: (url: string) => object = () => ({})) {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return url.includes("/search/") ? reply({ total_count: items.length, items, ...search }) : reply({ stargazers_count: stars, ...repo(url) });
  });
}
const none = new Set<number>();
const known = issue("one/app", 7, "Fix the parser");

describe("fetchLive", () => {
  it("returns stars and a newly merged fix, with links built here", async () => {
    api([issue("a/b", 9, "<img src=x onerror=alert(1)> new fix"), known]);
    const r = await fetchLive(sample(), none);
    expect(r?.stars).toEqual({ "a/b": 4321, "one/app": 4321 });
    expect(r?.merged[0]).toMatchObject({ r: "a/b", n: 9, d: "2026-09-02", t: "<img src=x onerror=alert(1)> new fix", u: "https://github.com/a/b/pull/9" });
  });
  it("asks only the public GitHub API", async () => {
    api([known]);
    await fetchLive(sample(), none);
    expect(calls.every((u) => u.startsWith("https://api.github.com/"))).toBe(true);
  });
  it("leaves out a repository with a filtered word or an excluded owner, and empties a title with one", async () => {
    api([issue("a/b", 9, "Support Secretword models"), issue("secretword/x", 2, "Fix"), issue("The-Work-Co/y", 3, "Fix"), known]);
    const r = await fetchLive(sample(), new Set([wordHash("secretword")]), ["work"]);
    expect(r?.merged.map((m) => [m.r, m.t])).toEqual([["a/b", ""], ["one/app", "Fix the parser"]]);
    expect(calls.join()).not.toMatch(/work-co|secretword/i);
  });
  it("adds the description and the lines of a new fix, and dates it in India", async () => {
    api([{ ...issue("a/b", 9, "Fix"), closed_at: "2026-09-02T19:30:00Z", id: 5 }, known], 10, {}, (u) => (u.includes("/pulls/9") ? { additions: 12, deletions: 3 } : { description: "A tool" }));
    const r = await fetchLive(sample(), none);
    expect(r?.merged[0]).toMatchObject({ d: "2026-09-03", id: 5, a: 12, x: 3 });
  });
  it("does not let one odd repository stop the others", async () => {
    api([issue("a/b", 9, "Fix"), issue("c/d", 4, "Fix"), known], 50, {}, (u) => (u.endsWith("/repos/a/b") ? { stargazers_count: "many" } : u.endsWith("/repos/one/app") ? { stargazers_count: 0 } : {}));
    const r = await fetchLive(sample(), none);
    expect(r?.merged).toHaveLength(3);
    expect(r?.stars).toEqual({ "one/app": 1500, "c/d": 50 });
    expect(r?.whole).toBe(false);
  });
  it("says the stars are checked only when every repository answered", async () => {
    api([issue("a/b", 9, "Fix"), known]);
    expect((await fetchLive(sample(), none))?.whole).toBe(true);
    const refused = (which: RegExp) =>
      vi.stubGlobal("fetch", async (url: string) => (url.includes("/search/") ? reply({ items: [issue("a/b", 9, "Fix"), known] }) : which.test(url) ? reply({ message: "rate limit" }, 403) : reply({ stargazers_count: 5000 })));
    refused(/repos/);
    const none1 = await fetchLive(sample(), none);
    expect(none1).toMatchObject({ whole: false, stars: { "one/app": 1500 } });
    expect(none1?.merged).toHaveLength(2); // the list itself did arrive
    refused(/a\/b/);
    expect((await fetchLive(sample(), none))?.whole).toBe(false);
  });
  it("shows a fix once after its repository was renamed", async () => {
    const base = sample();
    base.merged[0].id = 77;
    api([{ ...issue("new/name", 7, "Fix the parser"), id: 77 }]);
    expect((await fetchLive(base, none))?.merged.map((m) => m.r)).toEqual(["new/name"]);
  });
  it.each<[string, () => void]>([
    ["the API limit is reached", () => vi.stubGlobal("fetch", async () => reply({ message: "rate limit" }, 403))],
    ["the network is down", () => vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")))],
    ["the answer is not JSON", () => vi.stubGlobal("fetch", async () => reply("<html>"))],
    ["the answer has no items", () => vi.stubGlobal("fetch", async () => reply({}))],
    ["the search is incomplete", () => api([known], 5, { incomplete_results: true })],
    ["no fix comes back at all", () => api([])],
    ["items are junk", () => api([null, 5, {}])],
  ])("gives nothing when %s", async (_, set) => {
    set();
    expect(await fetchLive(sample(), none)).toBeNull();
  });
  it("still says the stars are checked with 13 repositories, one more than there were on 28 December 2026", async () => {
    api([known, ...Array.from({ length: 12 }, (_, i) => issue(`o/r${i}`, 1, "Fix"))]);
    expect((await fetchLive(sample(), none))?.whole).toBe(true);
  });
  it("asks for at most 20 repositories", async () => {
    api([known, ...Array.from({ length: 30 }, (_, i) => issue(`o/r${i}`, 1, "Fix"))]);
    const r = await fetchLive(sample(), none);
    expect(calls).toHaveLength(1 + 20 + 4); // the search, the repositories, and the lines of the newest four
    expect(r?.merged).toHaveLength(31); // the rest are listed without stars
    expect(r?.whole).toBe(false);
  });
});

describe("parseLive, on what session storage holds", () => {
  const good = { at: 1, merged: sample().merged, stars: sample().stars, whole: true };
  it("accepts what fetchLive saved", () => expect(parseLive(good, sample())).toEqual(good));
  it.each([null, "x", {}, { ...good, at: "1" }, { ...good, at: Date.now() + 1e9 }, { ...good, merged: [{}] }, { ...good, stars: { "one/app": "<b>" } }])(
    "refuses %j",
    (v) => expect(parseLive(v, sample())).toBeNull(),
  );
});
