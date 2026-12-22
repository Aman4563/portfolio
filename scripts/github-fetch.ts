// Network side of the GitHub snapshot. Pure helpers live in src/lib/github.ts.
import { isCopySafe, truncate } from "../src/lib/copy.ts";
import { commitsInWindow, dateInZone, isShownRepo, windowStart } from "../src/lib/github.ts";
import type { Commit, GithubSnapshot, Policy, RepoEntry, Skills } from "../src/lib/schema.ts";

const API = "https://api.github.com";
const TZ = "Asia/Kolkata";
const MAX_PAGES = 50;

export interface FetchOptions {
  token?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  content?: { repos: RepoEntry[]; skills: Skills; policy: Policy };
}

type Json = any; // GitHub payloads are validated field-by-field where used.

export function lastPage(link: string | null): number | undefined {
  const m = link?.match(/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return m ? Number(m[1]) : undefined;
}
export function nextLink(link: string | null): string | undefined {
  return link?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
}

class Client {
  token: string | undefined;
  fetchImpl: typeof fetch;
  constructor(token: string | undefined, fetchImpl: typeof fetch) {
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async raw(url: string): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "portfolio-snapshot",
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await this.fetchImpl(url.startsWith("http") ? url : API + url, { headers });
    if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
      const reset = res.headers.get("x-ratelimit-reset");
      const when = reset ? ` (resets ${new Date(Number(reset) * 1000).toISOString()})` : "";
      throw new Error(`GitHub API rate limit exhausted${when}: ${new URL(res.url || API + url, API).pathname}`);
    }
    return res;
  }

  /** GET one JSON document. Returns undefined when the status is one of `allow` (e.g. 404, 409). */
  async get(url: string, allow: readonly number[] = []): Promise<{ body: Json; link: string | null } | undefined> {
    const res = await this.raw(url);
    if (allow.includes(res.status)) return undefined;
    if (!res.ok) throw new Error(`GitHub API ${res.status} for ${url.replace(API, "")}`);
    return { body: await res.json(), link: res.headers.get("link") };
  }

  /** GET every page of a list, following the Link header. `pick` extracts the array from a page. */
  async all(url: string, pick: (b: Json) => Json[] = (b) => b): Promise<Json[]> {
    const out: Json[] = [];
    let next: string | undefined = url;
    for (let i = 0; next; i++) {
      if (i >= MAX_PAGES) throw new Error(`pagination exceeded ${MAX_PAGES} pages for ${url}`);
      const page = (await this.get(next))!;
      out.push(...pick(page.body));
      next = nextLink(page.link);
    }
    return out;
  }
}

function toCommit(repo: string, raw: Json, policy: Policy): Commit {
  const first: string = String(raw.commit.message ?? "").split("\n")[0].trim();
  return {
    repo,
    sha: raw.sha,
    message: first && isCopySafe(first, policy) ? truncate(first, 120) : null,
    date: raw.commit.author?.date ?? raw.commit.committer.date,
    url: raw.html_url,
  };
}

const splitRepoUrl = (u: string) => u.replace(/^.*\/repos\//, "");

export async function fetchSnapshot(opts: FetchOptions = {}): Promise<GithubSnapshot> {
  const now = opts.now ?? new Date();
  const client = new Client(opts.token, opts.fetchImpl ?? fetch);
  const content = opts.content ?? (await loadContent());
  const { policy } = content;
  const me = policy.login;
  const since = windowStart(now, TZ).toISOString().replace(".000Z", "Z");

  const repos: GithubSnapshot["repos"] = {};
  const commits: Commit[] = [];

  for (const entry of content.repos) {
    const r = entry.name;
    const meta = (await client.get(`/repos/${me}/${r}`, [404]))?.body;
    if (!meta) throw new Error(`allowlisted repo not found: ${r}`);
    if (meta.private) throw new Error(`allowlisted repo is private: ${r}`);
    if (meta.fork || !isShownRepo(`${me}/${r}`, policy)) continue;

    // An empty repo answers 409 ("Git Repository is empty"): it has no commits, which is not a failure.
    const one = await client.get(`/repos/${me}/${r}/commits?author=${me}&per_page=1`, [409]);
    const commitsTotal = one ? (lastPage(one.link) ?? (Array.isArray(one.body) ? one.body.length : 0)) : 0;

    const rawCommits = one ? await client.all(`/repos/${me}/${r}/commits?author=${me}&since=${since}&per_page=100`) : [];
    const repoCommits = commitsInWindow(
      rawCommits.map((c) => toCommit(r, c, policy)),
      now,
      TZ,
    );
    commits.push(...repoCommits);

    // The owner's own merged PRs only (not Dependabot's or other contributors').
    const merged = (await client.get(`/search/issues?q=repo:${me}/${r}+is:pr+is:merged+author:${me}`))!.body;
    const releases = (await client.all(`/repos/${me}/${r}/releases?per_page=100`)).filter((x) => !x.draft);
    const latest = [...releases].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))[0];
    // The CI chip reads the ci.yml workflow only: its newest completed run on the default branch. Other workflows
    // (CodeQL, Dependabot, scheduled jobs) never set it. No ci.yml (404) or no completed run means no chip.
    const ciRuns = await client.get(
      `/repos/${me}/${r}/actions/workflows/ci.yml/runs?branch=${meta.default_branch}&status=completed&exclude_pull_requests=true&per_page=1`,
      [404],
    );
    const run = ciRuns?.body.workflow_runs?.[0];
    const languages = (await client.get(`/repos/${me}/${r}/languages`))!.body;

    repos[r] = {
      commitsTotal,
      commitsLastYear: repoCommits.length,
      mergedPrs: merged.total_count,
      stars: meta.stargazers_count,
      pushedAt: meta.pushed_at,
      releases: {
        count: releases.length,
        ...(latest ? { latest: { tag: latest.tag_name, publishedAt: latest.published_at, url: latest.html_url } } : {}),
      },
      ...(run?.conclusion
        ? { ci: { conclusion: run.conclusion, url: run.html_url, updatedAt: run.updated_at } }
        : {}),
      languages,
    };
  }

  // External PRs: skip excluded owners and anything in a private repo. The repo name and the title are both written by
  // other people and both shown, so both go through the copy filter.
  const externalSearch = async (state: "merged" | "open") =>
    (await client.all(`/search/issues?q=author:${me}+is:pr+is:${state}+-user:${me}&per_page=100`, (b) => b.items)).filter(
      (i) => {
        const repo = splitRepoUrl(i.repository_url);
        const [owner] = repo.split("/");
        return (
          !policy.excludeOwners.some((o) => o.toLowerCase() === owner.toLowerCase()) && isCopySafe(`${repo} ${i.title}`, policy)
        );
      },
    );

  const externalPrs: GithubSnapshot["externalPrs"] = [];
  for (const i of await externalSearch("merged")) {
    const repo = splitRepoUrl(i.repository_url);
    const pr = (await client.get(`/repos/${repo}/pulls/${i.number}`, [404]))?.body;
    if (!pr || pr.base?.repo?.private || !pr.merged_at) continue;
    externalPrs.push({
      repo,
      number: i.number,
      title: i.title,
      url: i.html_url,
      mergedAt: pr.merged_at,
      additions: pr.additions,
      deletions: pr.deletions,
    });
  }
  externalPrs.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));

  const openExternalPrs: GithubSnapshot["openExternalPrs"] = [];
  for (const i of await externalSearch("open")) {
    const repo = splitRepoUrl(i.repository_url);
    const pr = (await client.get(`/repos/${repo}/pulls/${i.number}`, [404]))?.body;
    if (!pr || pr.base?.repo?.private) continue;
    openExternalPrs.push({ repo, number: i.number, title: i.title, url: i.html_url, createdAt: i.created_at });
  }

  const skillEvidence: GithubSnapshot["skillEvidence"] = [];
  for (const group of content.skills.groups)
    for (const item of group.items)
      for (const ev of item.evidence ?? []) {
        const file = (await client.get(`/repos/${me}/${ev.repo}/contents/${ev.path}`, [404]))?.body;
        const text =
          file && typeof file.content === "string" ? Buffer.from(file.content, "base64").toString("utf8") : "";
        skillEvidence.push({
          skill: item.name,
          repo: ev.repo,
          path: ev.path,
          verified: text.toLowerCase().includes(ev.needle.toLowerCase()),
        });
      }

  return {
    fetchedAt: now.toISOString(),
    login: me,
    repos,
    commits: commits.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    externalPrs,
    openExternalPrs,
    skillEvidence,
  };
}

async function loadContent() {
  const { loadPolicy, loadRepos, loadSkills } = await import("../src/lib/content.ts");
  return { repos: loadRepos(), skills: loadSkills(), policy: loadPolicy() };
}

export { dateInZone };
