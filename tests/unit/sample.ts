// A small valid snapshot, and fake GitHub answers, for the data tests.
import { addDays, type Snapshot } from "../../src/lib/snapshot.ts";

const fill = (n: number, v: number) => Array.from({ length: n }, () => v);

export function sample(at = "2026-09-03T06:00:00.000Z"): Snapshot {
  return {
    v: 1,
    at,
    read: { years: at, merged: at, stars: at, prs: at, release: at },
    act: {
      recent: { at, total: 6, commits: 4, prs: 1, issues: 1, from: "2026-09-01", n: [1, 2, 3] },
      "2025": { at, total: 365, commits: 300, prs: 40, issues: 25, from: "2025-01-01", n: fill(365, 1) },
    },
    merged: [{ r: "one/app", n: 7, d: "2026-09-02", t: "Fix the parser", u: "https://github.com/one/app/pull/7" }],
    stars: { "one/app": 1500 },
    fin: { prs: 12, releases: 3, tag: "v0.3.0" },
  };
}
export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export const reply = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
export const issue = (repo: string, number: number, title: string, day = "2026-09-02") => ({
  repository_url: `https://api.github.com/repos/${repo}`,
  number,
  title,
  closed_at: `${day}T10:00:00Z`,
  html_url: "javascript:alert(1)", // never used: links are built from the repository and number
});

/** The projects a search for stars asks for, as they stand in its address. */
export const askedFor = (url: string): string[] => (url.includes("/search/repositories?") ? [...url.matchAll(/repo:([^+&]+)/g)].map((m) => m[1]) : []);
/** GitHub's answer to a search for stars: what it knows `about` each project asked for. Null is a project it does not find, and a fork is found only when the search wants forks too. */
export function starSearch(url: string, about: (repo: string) => { fork?: boolean; [field: string]: unknown } | null) {
  const items = askedFor(url).flatMap((r) => {
    const found = about(r);
    return found && (!found.fork || url.includes("fork:true")) ? [{ full_name: r, fork: false, ...found }] : [];
  });
  return { total_count: items.length, incomplete_results: false, items };
}

/** GitHub's calendar answer for a query with from/to, with `count` contributions on every day. */
export function calendar(query: string, count = 1) {
  const [from, to] = [...query.matchAll(/(?:from|to):"(\d{4}-\d\d-\d\d)T/g)].map((m) => m[1]);
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push({ date: d, contributionCount: count });
  return {
    totalCommitContributions: 3,
    totalPullRequestContributions: 2,
    totalIssueContributions: 1,
    contributionCalendar: { weeks: [{ contributionDays: days }] },
  };
}
