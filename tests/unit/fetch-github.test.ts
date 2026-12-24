import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../../scripts/fetch-github.ts";
import { fetchSnapshot } from "../../scripts/github-fetch.ts";
import type { Policy } from "../../src/lib/schema.ts";
import { oldest, parseSnapshot, stale, type Snapshot } from "../../src/lib/snapshot.ts";
import { calendar, issue, reply } from "./sample.ts";

const policy: Policy = { source: "test", login: "Aman4563", neverShow: [], excludeOwners: ["Work"], bannedWords: ["Secretword"] };
const now = new Date("2026-09-03T06:00:00Z");
type Answer = (url: string, body: any) => Response | undefined;

/** A small GitHub. `change` may answer first. */
const github =
  (items: unknown[], change: Answer = () => undefined): typeof fetch =>
  async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const special = change(url, body);
    if (special) return special;
    if (url.endsWith("/graphql")) {
      const c = body.query.includes("contributionYears") ? { contributionYears: [2026, 2025] } : calendar(body.query);
      return reply({ data: { user: { contributionsCollection: c } } });
    }
    if (url.includes("per_page=1") && !url.includes("per_page=100")) return reply({ total_count: 40, items: [] });
    if (url.includes("/search/")) return reply({ total_count: items.length, items });
    if (url.includes("/releases")) return reply([{ tag_name: "v1.0.0", draft: true }, { tag_name: "v0.9.0" }, { tag_name: "v0.8.0" }]);
    if (url.includes("/pulls/")) return reply({ additions: 12, deletions: 3 });
    return reply({ stargazers_count: 10, description: "A tool", private: url.endsWith("/repos/a/hidden") });
  };
const waits: number[] = [];
const sleep = async (ms: number) => void waits.push(ms);
const ask = (items: unknown[], change?: Answer, previous?: Snapshot, at = now) => fetchSnapshot({ token: "t", policy, now: at, previous, sleep, fetchImpl: github(items, change) });
const get = async (...a: Parameters<typeof ask>) => (await ask(...a)).snapshot;
const one = issue("a/b", 1, "Fix the parser");

describe("fetchSnapshot", () => {
  it("makes a snapshot the page accepts, whose totals are the sum of the days", async () => {
    const s = await get([one]);
    expect(parseSnapshot(s, now.getTime())).toEqual(s);
    expect(s.act.recent).toMatchObject({ from: "2026-09-01", n: [1, 1, 1], total: 3, commits: 3 });
    expect(s.act["2025"].total).toBe(365);
    expect(s.fin).toEqual({ prs: 40, releases: 2, tag: "v0.9.0" });
  });
  it("leaves out excluded owners, private repositories and names with a filtered word", async () => {
    const s = await get([issue("work/x", 1, "Fix"), issue("a/hidden", 1, "Fix"), issue("a/secretword", 1, "Fix"), one]);
    expect(s.merged.map((m) => m.r)).toEqual(["a/b"]);
    expect(Object.keys(s.stars)).toEqual(["a/b"]);
  });
  it.each<[string, Answer, RegExp]>([
    ["the rate limit is reached", () => reply({}, 403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "4000000000" }), /rate limit reached, resets/],
    ["GitHub answers with an error", () => reply({}, 502), /502/],
    ["a search is incomplete", (u) => (u.includes("/search/") ? reply({ incomplete_results: true, items: [], total_count: 0 }) : undefined), /timed out/],
    ["GraphQL reports an error", (u) => (u.endsWith("/graphql") ? reply({ errors: [{ message: "no access" }] }) : undefined), /no access/],
    [
      "a day is missing",
      (_, b) => (b && !b.query.includes("contributionYears") ? reply({ data: { user: { contributionsCollection: { contributionCalendar: { weeks: [] } } } } }) : undefined),
      /no count for/,
    ],
  ])("fails when %s", async (_, change, message) => {
    await expect(get([one], change)).rejects.toThrow(message);
  });
  it("adds lines, a description and GitHub's own number, and empties a title with a filtered word", async () => {
    const s = await get([{ ...one, id: 5, title: "Add secretword" }]);
    expect(s.merged[0]).toMatchObject({ id: 5, a: 12, x: 3, t: "" });
  });
  it("keeps the latest full release when a prerelease is newer", async () => {
    const tags = (list: object[]): Answer => (u) => (u.includes("/releases") ? reply(list) : undefined);
    expect((await get([one], tags([{ tag_name: "v0.19.0-rc1", prerelease: true }, { tag_name: "v0.18.0" }]))).fin).toMatchObject({ tag: "v0.18.0", releases: 2 });
    const only = await get([one], tags([{ tag_name: "v0.19.0-rc1", prerelease: true }]));
    expect(only.fin.tag).toBe("v0.19.0-rc1");
    expect(parseSnapshot(only, now.getTime())).not.toBeNull();
  });
  it("still works in October 2027: every range is a year at most", async () => {
    const at = new Date("2027-10-15T06:00:00Z");
    const ranges: number[] = [];
    const s = await get(
      [one],
      (_, b) => {
        const [from, to] = [...(b?.query ?? "").matchAll(/(?:from|to):"(\d{4}-\d\d-\d\d)T/g)].map((m) => m[1]);
        if (from) ranges.push((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1);
        return b?.query.includes("contributionYears") ? reply({ data: { user: { contributionsCollection: { contributionYears: [2027, 2026] } } } }) : undefined;
      },
      undefined,
      at,
    );
    expect(Math.max(...ranges)).toBeLessThanOrEqual(366);
    expect(s.act.recent.from).toBe("2026-10-16");
    expect(s.act.recent.n).toHaveLength(365);
    expect(Object.keys(s.act).sort()).toEqual(["2026", "2027", "recent"]);
    expect(parseSnapshot(s, at.getTime())).toEqual(s);
  });
});

describe("one odd answer", () => {
  const days = (query: string, n: number) => reply({ data: { user: { contributionsCollection: calendar(query, n) } } });
  const good = () => get([one]);
  it.each<[string, Answer, (s: Snapshot) => unknown]>([
    ["a year fails", (_, b) => (b?.query.includes("2025-01-01") ? reply({}, 404) : undefined), (s) => s.act["2025"]],
    ["a year comes back empty", (_, b) => (b?.query.includes("2025-01-01") ? days(b.query, 0) : undefined), (s) => s.act["2025"]],
    ["the years are missing", (_, b) => (b?.query.includes("contributionYears") ? reply({ data: { user: { contributionsCollection: {} } } }) : undefined), (s) => Object.keys(s.act).sort()],
    ["the releases have a strange tag", (u) => (u.includes("/releases") ? reply([{ tag_name: "nightly" }]) : undefined), (s) => s.fin],
    ["the pull request count is zero", (u) => (u.includes("per_page=1&") || u.endsWith("per_page=1") ? reply({ total_count: 0, items: [] }) : undefined), (s) => s.fin.prs],
    ["the merged list is empty", (u) => (u.includes("per_page=100&page") ? reply({ total_count: 0, items: [] }) : undefined), (s) => s.merged],
    ["stars are zero", (u) => (u.endsWith("/repos/a/b") ? reply({ stargazers_count: 0, private: false }) : undefined), (s) => s.stars],
  ])("keeps the last good value when %s, and reads the rest", async (_, change, part) => {
    const previous = await good();
    const { snapshot, problems } = await ask([one], change, previous, new Date("2026-09-04T06:00:00Z"));
    expect(part(snapshot)).toEqual(part(previous));
    expect(problems).toHaveLength(1);
    expect(snapshot.act.recent.n).toHaveLength(4); // the rest moved on
  });
  const DAY = 86_400_000;
  const after = (days: number) => new Date(now.getTime() + days * DAY);
  it("a part that keeps its value keeps its date, however many days it fails, and the rest is dated today", async () => {
    const down: Answer = (u, b) => (u.includes("/releases") || u.endsWith("/repos/a/b") || b?.query.includes('from:"2026-09') ? reply({}, 404) : undefined);
    let s = await good();
    for (const day of [1, 2, 8]) s = (await ask([one], down, s, after(day))).snapshot;
    const then = now.toISOString();
    const today = after(8).toISOString();
    expect(s.at).toBe(today);
    expect(s.read).toEqual({ years: today, merged: today, stars: then, prs: today, release: then });
    expect([s.act.recent.at, s.act["2025"].at]).toEqual([then, today]);
    expect(parseSnapshot(s, after(8).getTime())).toEqual(s);
    expect(stale(s, after(8).getTime()).map((x) => x.split(",")[0])).toEqual(["recent", "stars", "release"]);
    const well = (await ask([one], undefined, s, after(9))).snapshot;
    expect(stale(well, after(9).getTime())).toEqual([]);
    expect(oldest(well)).toBe(after(9).toISOString());
  });
  it("does not wait for a new year that cannot be read yet", async () => {
    const previous = await good();
    const { snapshot, problems } = await ask(
      [one],
      (_, b) => {
        if (b?.query.includes("contributionYears")) return reply({ data: { user: { contributionsCollection: { contributionYears: [2027, 2026, 2025] } } } });
        return b?.query.includes('from:"2027') ? reply({}, 404) : undefined;
      },
      previous,
      new Date("2027-01-01T06:00:00Z"),
    );
    expect(snapshot.act["2027"]).toBeUndefined();
    expect(problems.join()).toContain("2027");
  });
  it("fails when nothing at all can be read, even with a last good file", async () => {
    await expect(ask([one], () => reply({}, 404), await good())).rejects.toThrow("nothing could be read");
  });
  it("hides a new repository until GitHub says it is public", async () => {
    const { snapshot } = await ask([issue("new/one", 2, "Fix"), one], (u) => (u.endsWith("/repos/new/one") ? reply({}, 404) : undefined), await good());
    expect(snapshot.merged.map((m) => m.r)).toEqual(["a/b"]);
  });
});

describe("rate limits", () => {
  const limited = (times: number, headers: Record<string, string>): Answer => {
    let n = 0;
    return (u) => (u.includes("/releases") && n++ < times ? reply({}, 403, headers) : undefined);
  };
  it("waits as long as GitHub says and asks again", async () => {
    waits.length = 0;
    expect((await get([one], limited(2, { "retry-after": "7" }))).fin.tag).toBe("v0.9.0");
    expect(waits).toEqual([7000, 7000]);
  });
  it("gives up at once when the limit lasts long", async () => {
    waits.length = 0;
    await expect(get([one], limited(9, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Date.now() / 1000 + 3000) }))).rejects.toThrow("rate limit reached");
    expect(waits).toEqual([]);
  });
});

describe("the script", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "snapshot-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });
  const run = (fetchImpl: typeof fetch) => main(["--out", join(dir, "github.json")], { token: "a-token", policy, now, sleep, fetchImpl });

  it("writes the file and leaves nothing else behind", async () => {
    expect(await run(github([one]))).toBe(0);
    expect(readdirSync(dir)).toEqual(["github.json"]);
    expect(parseSnapshot(JSON.parse(readFileSync(join(dir, "github.json"), "utf8")), now.getTime())).not.toBeNull();
  });
  it("keeps the old file and fails when GitHub does not answer properly", async () => {
    writeFileSync(join(dir, "github.json"), "old");
    expect(await run(github([one], () => reply({}, 500)))).toBe(1);
    expect(await run(github([]))).toBe(1); // no merged fix at all: not believable
    expect(readFileSync(join(dir, "github.json"), "utf8")).toBe("old");
    expect(readdirSync(dir)).toEqual(["github.json"]);
  });
  it("keeps the last good part from the file it replaces, says so, and still succeeds", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await run(github([one]))).toBe(0);
    expect(await run(github([one], (u) => (u.includes("/releases") ? reply({}, 404) : undefined)))).toBe(0);
    expect(warn.mock.calls.flat().join()).toMatch(/kept the previous value, finresearch releases/);
    expect(JSON.parse(readFileSync(join(dir, "github.json"), "utf8")).fin.tag).toBe("v0.9.0");
  });
  it("never prints the token", async () => {
    await run(github([one]));
    await run(github([one], () => reply({}, 401)));
    const said = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls].flat().join("\n");
    expect(said).not.toContain("a-token");
  });
});
