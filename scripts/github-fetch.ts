// Gathers every GitHub number on the page into one snapshot (src/lib/snapshot.ts). Only public data is read. Each part
// is read on its own: one that fails, or that cannot be true, keeps the value of the previous snapshot.
import type { Policy } from "../src/lib/schema.ts";
import { addDays, badPeriod, fell, indiaDay, listFell, ownerSkipped, prUrl, recentFrom, shown, wordHash, type Merged, type Part, type Period, type Snapshot } from "../src/lib/snapshot.ts";

const API = "https://api.github.com";
const MAX_PAGES = 10; // the search API stops at 1,000 results
const TRIES = 4;
const LONGEST_WAIT = 90; // seconds

type Json = any; // GitHub answers are checked where they are used, and the whole snapshot again before it is written.

export interface FetchOptions {
  token: string;
  policy: Policy;
  /** The last good snapshot, for the parts that cannot be read today. */
  previous?: Snapshot | null;
  fetchImpl?: typeof fetch;
  now?: Date;
  sleep?: (ms: number) => Promise<void>;
}

class Client {
  token: string;
  fetchImpl: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  constructor(token: string, fetchImpl: typeof fetch, sleep: (ms: number) => Promise<void>) {
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.sleep = sleep;
  }

  /** Asks again after a rate limit, a server error or a lost connection, and gives up when the wait would be long. */
  async call(path: string, body?: unknown): Promise<Json> {
    for (let tries = 1; ; tries++) {
      let wait = 2 ** tries;
      let problem: string;
      try {
        const res = await this.fetchImpl(API + path, {
          method: body ? "POST" : "GET",
          signal: AbortSignal.timeout(20_000),
          headers: {
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "portfolio-snapshot",
            Authorization: `Bearer ${this.token}`,
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const after = Number(res.headers.get("retry-after"));
        const spent = res.headers.get("x-ratelimit-remaining") === "0";
        if (res.ok) {
          const answer = await res.json();
          if (!answer?.errors?.some?.((e: Json) => e.type === "RATE_LIMITED")) return answer;
          problem = "GitHub API rate limit reached";
        } else if (res.status === 429 || (res.status === 403 && (spent || after))) {
          const reset = Number(res.headers.get("x-ratelimit-reset"));
          problem = `GitHub API rate limit reached${reset ? `, resets ${new Date(reset * 1000).toISOString()}` : ""}`;
          wait = after || (spent && reset ? Math.max(1, reset - Date.now() / 1000 + 1) : wait);
        } else if (res.status >= 500) problem = `GitHub API ${res.status}`;
        else throw Object.assign(new Error(`GitHub API ${res.status} for ${path}`), { final: true });
      } catch (e) {
        if ((e as { final?: boolean }).final) throw e;
        problem = e instanceof Error ? e.message : String(e);
      }
      if (tries === TRIES || wait > LONGEST_WAIT) throw new Error(`${problem}: ${path}`);
      await this.sleep(wait * 1000);
    }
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
      if (!Array.isArray(body.items)) throw new Error(`GitHub search gave no list: ${q}`);
      out.push(...body.items);
      if (out.length >= body.total_count || body.items.length === 0) break;
    }
    return out;
  }

  async count(q: string): Promise<number> {
    const body = await this.call(`/search/issues?q=${q}&per_page=1`);
    if (body.incomplete_results || !Number.isInteger(body.total_count)) throw new Error(`GitHub search timed out: ${q}`);
    return body.total_count;
  }
}

/** One period's contributions, a year at most: GitHub refuses longer ranges. The total is the sum of the days shown, so the chart and the figure always agree. */
async function period(client: Client, login: string, from: string, to: string, at: string): Promise<Period> {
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
    at,
    total: n.reduce((a, b) => a + b, 0),
    commits: c.totalCommitContributions,
    prs: c.totalPullRequestContributions,
    issues: c.totalIssueContributions,
    from,
    n,
  };
}

export interface Answer {
  snapshot: Snapshot;
  /** The parts that kept their previous value, and why. */
  problems: string[];
}

export async function fetchSnapshot({ token, policy, previous = null, fetchImpl = fetch, now = new Date(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: FetchOptions): Promise<Answer> {
  const client = new Client(token, fetchImpl, sleep);
  const me = policy.login;
  const end = indiaDay(now);
  const problems: string[] = [];
  let read = 0;
  const at = now.toISOString();
  const dates = {} as Snapshot["read"];

  /** One part of the snapshot: today's value, or the previous one, with its date, when today's is missing or cannot be true. A period carries its own date. */
  async function part<T>(what: string, get: () => Promise<T>, before: T | undefined, odd: (before: T, after: T) => string | false = () => false, name?: Part): Promise<T> {
    let why: string;
    try {
      const value = await get();
      const wrong = before !== undefined && odd(before, value);
      if (!wrong) {
        read += 1;
        if (name) dates[name] = at;
        return value;
      }
      why = wrong;
    } catch (e) {
      why = e instanceof Error ? e.message : String(e);
    }
    if (before === undefined) throw new Error(`${what}: ${why}`);
    problems.push(`${what}: ${why}`);
    if (name) dates[name] = previous!.read[name];
    return before;
  }

  const act: Snapshot["act"] = { recent: await part("recent", () => period(client, me, recentFrom(end), end, at), previous?.act.recent, badPeriod) };
  const known = Object.keys(previous?.act ?? {}).filter((k) => k !== "recent").map(Number);
  const years = await part(
    "years",
    async () => {
      const { contributionYears: list } = await client.query(`query{user(login:"${me}"){contributionsCollection{contributionYears}}}`);
      if (!Array.isArray(list) || list.length === 0) throw new Error("GitHub gave no years");
      return list as number[];
    },
    known.length ? known : undefined,
    undefined,
    "years",
  );
  for (const y of known) if (!years.includes(y)) problems.push(`${y}: missing from the list of years`);
  for (const y of new Set([...years, ...known])) {
    const get = () => part(`${y}`, () => period(client, me, `${y}-01-01`, `${y}-12-31` < end ? `${y}-12-31` : end, at), previous?.act[y], badPeriod);
    if (!previous || previous.act[y]) act[y] = await get();
    else
      try {
        act[y] = await get();
      } catch (e) {
        problems.push(e instanceof Error ? e.message : String(e)); // a new year can wait a day
      }
  }

  // Names and titles are written by other people and shown on the page, so all go through its filter.
  // A repository that is private, or whose owner is on the exclude list, is never shown.
  const skip = new Set(policy.bannedWords.map(wordHash));
  const stars: Snapshot["stars"] = {};
  const list = await part(
    "merged fixes",
    async () => {
      const found: Merged[] = (await client.search(`author:${me}+type:pr+is:merged+-user:${me}`)).map((i) => {
        const r = String(i.repository_url).replace(/^.*\/repos\//, "");
        return { r, n: i.number, d: indiaDay(i.closed_at), t: String(i.title).slice(0, 300), u: prUrl(r, i.number), id: i.id };
      });
      const kept = shown({ merged: found }, skip, policy.excludeOwners).merged;
      if (!kept.length) throw new Error("GitHub gave none");
      return kept;
    },
    previous?.merged.filter((m) => !ownerSkipped(m.r, policy.excludeOwners)),
    (a, b) => listFell(a.length, b.length) && `only ${b.length} of ${a.length}`,
    "merged",
  );
  const hidden = new Set<string>();
  dates.stars = at;
  for (const r of new Set(list.map((m) => m.r))) {
    try {
      const repo = await client.call(`/repos/${r}`);
      if (repo.private !== false) {
        hidden.add(r);
        continue;
      }
      const before = previous?.stars[r];
      if (!Number.isInteger(repo.stargazers_count) || (before !== undefined && fell(before, repo.stargazers_count))) throw new Error(`odd star count ${repo.stargazers_count}`);
      stars[r] = repo.stargazers_count;
      read += 1;
    } catch (e) {
      problems.push(`${r}: ${e instanceof Error ? e.message : String(e)}`);
      // Never seen before, so not known to be public: it waits for a day when GitHub says so.
      if (!previous?.merged.some((m) => m.r === r)) hidden.add(r);
      if (previous?.stars[r] !== undefined) {
        stars[r] = previous.stars[r];
        dates.stars = previous.read.stars;
      }
    }
  }
  const merged = list.filter((m) => !hidden.has(m.r));
  merged.sort((a, b) => b.d.localeCompare(a.d) || a.r.localeCompare(b.r) || b.n - a.n);
  // Lines changed do not change after a merge, so each is asked for once.
  const lines = new Map(previous?.merged.filter((m) => m.a !== undefined).map((m) => [m.u, { a: m.a, x: m.x }]));
  for (const m of merged) {
    if (lines.has(m.u)) Object.assign(m, lines.get(m.u));
    else
      try {
        const { additions: a, deletions: x } = await client.call(`/repos/${m.r}/pulls/${m.n}`);
        if (Number.isInteger(a) && Number.isInteger(x)) Object.assign(m, { a, x });
      } catch (e) {
        problems.push(`${m.u}: ${e instanceof Error ? e.message : String(e)}`);
      }
  }

  // My own merged pull requests only, not the ones an update bot opened.
  const own = previous?.fin;
  const less = (a: number, b: number) => fell(a, b) && `fell from ${a} to ${b}`;
  const prs = await part("finresearch pull requests", () => client.count(`repo:${me}/finresearch+type:pr+is:merged+author:${me}`), own?.prs, less, "prs");
  const release = await part(
    "finresearch releases",
    async () => {
      const all = ((await client.call(`/repos/${me}/finresearch/releases?per_page=100`)) as Json[]).filter((x) => !x.draft);
      const latest = all.find((x) => !x.prerelease && !String(x.tag_name).includes("-")) ?? all[0];
      if (!/^v\d+\.\d+\.\d+(-[\w.-]+)?$/.test(latest?.tag_name)) throw new Error("no release with a version");
      return { releases: all.length, tag: latest.tag_name as string };
    },
    own && { releases: own.releases, tag: own.tag },
    (a, b) => less(a.releases, b.releases),
    "release",
  );
  if (read === 0) throw new Error(`nothing could be read from GitHub. ${problems[0]}`);
  return { snapshot: { v: 1, at, read: dates, act, merged, stars, fin: { prs, ...release } }, problems };
}
