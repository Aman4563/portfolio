import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLive, parseLive } from "../../src/lib/live.ts";
import { wordHash } from "../../src/lib/snapshot.ts";
import { askedFor, issue, reply, sample, starSearch } from "./sample.ts";

afterEach(() => vi.unstubAllGlobals());
const calls: string[] = [];
/** Answers the search for fixes with these items, the searches for stars with this many for every project, or with what `repo` says of one, and the question for a fix's lines with `lines`. */
function api(items: unknown[], stars: unknown = 4321, search: object = {}, repo: (name: string) => object | null = () => ({}), lines: object = {}) {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    if (url.includes("/search/issues?")) return reply({ total_count: items.length, items, ...search });
    if (!url.includes("/search/repositories?")) return reply(lines);
    return reply(starSearch(url, (r) => {
      const said = repo(r);
      return said && { stargazers_count: stars, ...said };
    }));
  });
}
/** Lets what `api` set up answer all but these requests, which get this answer. */
function except(which: (url: string) => boolean, answer: () => Response) {
  const rest = fetch as unknown as (url: string) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string) => (which(url) ? answer() : rest(url)));
}
const refused = () => reply({ message: "rate limit" }, 403);
/** What each search for stars asked. */
const queries = () => calls.filter((u) => u.includes("/search/repositories?")).map((u) => /[?&]q=([^&]*)/.exec(u)![1]);
const none = new Set<number>();
const known = issue("one/app", 7, "Fix the parser");
/** The known fix and one in each of `n - 1` other projects, all with names of 21 characters. */
const inProjects = (n: number) => [known, ...Array.from({ length: n - 1 }, (_, i) => issue(`owner-${100 + i}/project-${100 + i}`, 1, "Fix"))];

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
    api([{ ...issue("a/b", 9, "Fix"), closed_at: "2026-09-02T19:30:00Z", id: 5 }, known], 10, {}, () => ({ description: "A tool" }), { additions: 12, deletions: 3 });
    const r = await fetchLive(sample(), none);
    expect(r?.merged[0]).toMatchObject({ d: "2026-09-03", id: 5, a: 12, x: 3 });
    expect(calls).toContain("https://api.github.com/repos/a/b/pulls/9");
  });
  it("does not let one odd repository stop the others", async () => {
    api([issue("a/b", 9, "Fix"), issue("c/d", 4, "Fix"), known], 50, {}, (r) => (r === "a/b" ? { stargazers_count: "many" } : r === "one/app" ? { stargazers_count: 0 } : {}));
    const r = await fetchLive(sample(), none);
    expect(r?.merged).toHaveLength(3);
    expect(r?.stars).toEqual({ "one/app": 1500, "c/d": 50 });
    expect(r?.whole).toBe(false);
  });
  it("says the stars are checked only when every repository answered", async () => {
    api([issue("a/b", 9, "Fix"), known]);
    expect((await fetchLive(sample(), none))?.whole).toBe(true);
    except((u) => askedFor(u).length > 0, refused);
    const none1 = await fetchLive(sample(), none);
    expect(none1).toMatchObject({ whole: false, stars: { "one/app": 1500 } });
    expect(none1?.merged).toHaveLength(2); // the list itself did arrive
  });
  it("keeps the old number of a project missing from the answer, and updates the others", async () => {
    api([issue("a/b", 9, "Fix"), known], 5000, {}, (r) => (r === "one/app" ? null : {}));
    expect(await fetchLive(sample(), none)).toMatchObject({ whole: false, stars: { "a/b": 5000, "one/app": 1500 } });
  });
  it.each<[string, () => Response]>([
    ["refused", refused],
    ["not what was expected", () => reply({ items: "none" })],
  ])("keeps the old numbers of one search for stars that is %s, and updates the others", async (_, answer) => {
    api(inProjects(21), 5000);
    except((u) => askedFor(u).includes("one/app"), answer);
    const r = await fetchLive(sample(), none);
    expect(r).toMatchObject({ whole: false, stars: { "one/app": 1500, "owner-119/project-119": 5000 } });
    expect(r?.merged).toHaveLength(21);
  });
  it("finds a project whatever capitals GitHub writes it with, and keeps the name the list has", async () => {
    api([known], 5000, {}, (r) => ({ full_name: r.toUpperCase() }));
    expect(await fetchLive(sample(), none)).toMatchObject({ whole: true, stars: { "one/app": 5000 } });
  });
  it("takes no project it did not ask for, and minds no junk beside the right ones", async () => {
    api([known], 5000);
    except((u) => askedFor(u).length > 0, () => reply({ items: [null, 5, {}, { full_name: "some/other", stargazers_count: 9 }, { full_name: "one/app", stargazers_count: 5000 }] }));
    const r = await fetchLive(sample(), none);
    expect(r?.stars).toEqual({ "one/app": 5000 });
    expect(r?.whole).toBe(true);
  });
  it("finds a project that is a fork too", async () => {
    api([known], 5000, {}, () => ({ fork: true }));
    expect(await fetchLive(sample(), none)).toMatchObject({ whole: true, stars: { "one/app": 5000 } });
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
  // A search holds eight names of 21 characters, and the first one the known project as well: 9, 17, 25, 33, 41, 49.
  it.each([
    [21, 3],
    [45, 6],
  ])("checks the stars of %i projects with %i searches", async (projects, searches) => {
    api(inProjects(projects), 5000);
    const r = await fetchLive(sample(), none);
    expect(r?.whole).toBe(true);
    expect(Object.values(r!.stars)).toEqual(Array(projects).fill(5000));
    expect(calls).toHaveLength(1 + searches + 4); // the list of fixes, the stars, and the lines of the newest four
    for (const q of queries()) expect(q.length).toBeLessThanOrEqual(240);
  });
  it("asks for stars with at most six searches, and the projects that do not fit keep their number", async () => {
    const base = sample();
    base.stars["owner-158/project-158"] = 7;
    api(inProjects(60), 5000);
    const r = await fetchLive(base, none);
    expect(calls).toHaveLength(1 + 6 + 4);
    expect(queries().flatMap((q) => q.match(/repo:/g))).toHaveLength(49);
    expect(r?.merged).toHaveLength(60);
    expect(r?.whole).toBe(false);
    expect(r?.stars).toMatchObject({ "one/app": 5000, "owner-147/project-147": 5000, "owner-158/project-158": 7 });
    expect(r?.stars).not.toHaveProperty("owner-148/project-148");
  });
  it.each<[string, number, number[]]>([
    ["puts two names that make 240 characters into one search for stars", 9, [240]],
    ["puts two names that make 241 characters into two", 10, [126, 124]],
  ])("%s", async (_, owner, lengths) => {
    const base = sample();
    base.merged = [];
    api([issue(`${"a".repeat(owner)}/${"b".repeat(100)}`, 1, "Fix"), issue(`${"c".repeat(18)}/${"d".repeat(90)}`, 1, "Fix")]);
    expect((await fetchLive(base, none))?.whole).toBe(true);
    expect(queries().map((q) => q.length)).toEqual(lengths);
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
