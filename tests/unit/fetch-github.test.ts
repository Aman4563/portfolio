import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../../scripts/fetch-github.ts";
import { fetchSnapshot, today } from "../../scripts/github-fetch.ts";
import type { Policy } from "../../src/lib/schema.ts";
import { parseSnapshot } from "../../src/lib/snapshot.ts";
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
    return reply({ stargazers_count: 10, private: url.endsWith("/repos/a/hidden") });
  };
const get = (items: unknown[], change?: Answer) => fetchSnapshot({ token: "t", policy, now, fetchImpl: github(items, change) });
const one = issue("a/b", 1, "Fix the parser");

describe("fetchSnapshot", () => {
  it("makes a snapshot the page accepts, whose totals are the sum of the days", async () => {
    const s = await get([one]);
    expect(parseSnapshot(s, now.getTime())).toEqual(s);
    expect(s.act.recent).toMatchObject({ from: "2026-09-01", n: [1, 1, 1], total: 3, commits: 3 });
    expect(s.act["2025"].total).toBe(365);
    expect(s.fin).toEqual({ prs: 40, releases: 2, tag: "v0.9.0" });
  });
  it("leaves out excluded owners, private repositories and titles with a banned word", async () => {
    const s = await get([issue("work/x", 1, "Fix"), issue("a/hidden", 1, "Fix"), issue("a/c", 1, "Add secretword"), one]);
    expect(s.merged.map((m) => m.r)).toEqual(["a/b"]);
    expect(Object.keys(s.stars)).toEqual(["a/b"]);
  });
  it.each<[string, Answer, RegExp]>([
    ["the rate limit is reached", () => reply({}, 403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1788000000" }), /rate limit reached, resets/],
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
  it("counts days on Gurugram's calendar", () => {
    expect(today(new Date("2026-09-03T18:29:00Z"))).toBe("2026-09-03");
    expect(today(new Date("2026-09-03T18:31:00Z"))).toBe("2026-09-04");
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
  const run = (fetchImpl: typeof fetch) => main(["--out", join(dir, "github.json")], { token: "a-token", policy, now, fetchImpl });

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
  it("never prints the token", async () => {
    await run(github([one]));
    await run(github([one], () => reply({}, 401)));
    const said = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls].flat().join("\n");
    expect(said).not.toContain("a-token");
  });
});
