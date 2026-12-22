// Gathers every GitHub number on the page into one snapshot (src/lib/snapshot.ts). Only public data is read, and a
// partial answer is an error: the caller keeps the file it already has.
import { isCopySafe } from "../src/lib/copy.ts";
import type { Policy } from "../src/lib/schema.ts";
import { RECENT_FROM, addDays, prUrl, type Merged, type Period, type Snapshot } from "../src/lib/snapshot.ts";

const API = "https://api.github.com";
const MAX_PAGES = 10; // the search API stops at 1,000 results

type Json = any; // GitHub answers are checked where they are used, and the whole snapshot again before it is written.

export interface FetchOptions {
  token: string;
  policy: Policy;
  fetchImpl?: typeof fetch;
  now?: Date;
}

/** Today's date in Gurugram, the calendar GitHub files my own work under. */
export const today = (now: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

class Client {
  token: string;
  fetchImpl: typeof fetch;
  constructor(token: string, fetchImpl: typeof fetch) {
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async call(path: string, body?: unknown): Promise<Json> {
    const res = await this.fetchImpl(API + path, {
      method: body ? "POST" : "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "portfolio-snapshot",
        Authorization: `Bearer ${this.token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      throw new Error(`GitHub API rate limit reached${reset ? `, resets ${new Date(reset * 1000).toISOString()}` : ""}: ${path}`);
    }
    if (!res.ok) throw new Error(`GitHub API ${res.status} for ${path}`);
    return res.json();
  }

  async query(query: string): Promise<Json> {
    const { data, errors } = await this.call("/graphql", { query });
    if (errors?.length || !data?.user) throw new Error(`GitHub GraphQL: ${errors?.[0]?.message ?? "no user in the answer"}`);
    return data.user.contributionsCollection;
  }

  async search(q: string): Promise<Json[]> {
    const out: Json[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const body = await this.call(`/search/issues?q=${q}&per_page=100&page=${page}`);
      if (body.incomplete_results) throw new Error(`GitHub search timed out: ${q}`);
      out.push(...body.items);
      if (out.length >= body.total_count || body.items.length === 0) break;
    }
    return out;
  }

  async count(q: string): Promise<number> {
    const body = await this.call(`/search/issues?q=${q}&per_page=1`);
    if (body.incomplete_results) throw new Error(`GitHub search timed out: ${q}`);
    return body.total_count;
  }
}

/** One period's contributions. The total is the sum of the days shown, so the chart and the figure always agree. */
async function period(client: Client, login: string, from: string, to: string): Promise<Period> {
  const c = await client.query(
    `query{user(login:"${login}"){contributionsCollection(from:"${from}T00:00:00Z",to:"${to}T23:59:59Z"){totalCommitContributions totalPullRequestContributions totalIssueContributions contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
  );
  const days = new Map<string, number>(
    c.contributionCalendar.weeks.flatMap((w: Json) => w.contributionDays.map((d: Json) => [d.date, d.contributionCount])),
  );
  const n: number[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const count = days.get(day);
    if (count === undefined) throw new Error(`GitHub returned no count for ${day}`);
    n.push(count);
  }
  return {
    total: n.reduce((a, b) => a + b, 0),
    commits: c.totalCommitContributions,
    prs: c.totalPullRequestContributions,
    issues: c.totalIssueContributions,
    from,
    n,
  };
}

export async function fetchSnapshot({ token, policy, fetchImpl = fetch, now = new Date() }: FetchOptions): Promise<Snapshot> {
  const client = new Client(token, fetchImpl);
  const me = policy.login;
  const end = today(now);

  const act: Snapshot["act"] = { recent: await period(client, me, RECENT_FROM, end) };
  const { contributionYears } = await client.query(`query{user(login:"${me}"){contributionsCollection{contributionYears}}}`);
  for (const y of contributionYears as number[]) act[y] = await period(client, me, `${y}-01-01`, `${y}-12-31` < end ? `${y}-12-31` : end);

  // Repository names and titles are written by other people and shown on the page, so both go through the copy filter.
  // A repository that is private, or whose owner is on the exclude list, is never shown.
  const merged: Merged[] = [];
  const stars: Snapshot["stars"] = {};
  const hidden = new Set(policy.excludeOwners.map((o) => o.toLowerCase()));
  for (const i of await client.search(`author:${me}+type:pr+is:merged+-user:${me}`)) {
    const r = String(i.repository_url).replace(/^.*\/repos\//, "");
    if (hidden.has(r.split("/")[0].toLowerCase()) || !isCopySafe(`${r} ${i.title}`, policy)) continue;
    if (!Object.hasOwn(stars, r)) {
      const repo = await client.call(`/repos/${r}`);
      if (repo.private) continue;
      stars[r] = repo.stargazers_count;
    }
    merged.push({ r, n: i.number, d: i.closed_at.slice(0, 10), t: String(i.title).slice(0, 300), u: prUrl(r, i.number) });
  }
  merged.sort((a, b) => b.d.localeCompare(a.d) || a.r.localeCompare(b.r) || b.n - a.n);

  // My own merged pull requests only, not the ones an update bot opened.
  const prs = await client.count(`repo:${me}/finresearch+type:pr+is:merged+author:${me}`);
  const releases = ((await client.call(`/repos/${me}/finresearch/releases?per_page=100`)) as Json[]).filter((x) => !x.draft);
  if (!releases.length) throw new Error("finresearch has no release");
  return { v: 1, at: now.toISOString(), act, merged, stars, fin: { prs, releases: releases.length, tag: releases[0].tag_name } };
}
