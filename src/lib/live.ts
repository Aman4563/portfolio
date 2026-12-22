import { isCopySafeWith, truncate } from "./copy.ts";
import type { Commit } from "./schema.ts";

const TIMEOUT_MS = 4000;
const API = "https://api.github.com";

type RawCommit = { sha?: unknown; commit?: { message?: unknown; author?: { date?: unknown } | null; committer?: { date?: unknown } | null }; html_url?: unknown };

function toCommit(repo: string, raw: RawCommit, bannedWords: string[]): Commit | null {
  const first = typeof raw.commit?.message === "string" ? raw.commit.message.split("\n")[0].trim() : "";
  const date = raw.commit?.author?.date ?? raw.commit?.committer?.date;
  if (!first || typeof raw.sha !== "string" || typeof date !== "string" || typeof raw.html_url !== "string") return null;
  if (!isCopySafeWith(first, bannedWords)) return null;
  return { repo, sha: raw.sha, message: truncate(first, 120), date, url: raw.html_url };
}

// One request per page view for each set of arguments: the now line (client:idle) and the push feed (client:visible)
// ask for the same repos, at different times, and share the first answer.
const shared = new Map<string, Promise<Commit[] | null>>();

/** Forgets the shared answers (tests only; a page view keeps them). */
export function resetLiveCommits(): void {
  shared.clear();
}

/**
 * Newest commits across the given repos (callers pass only allowlisted repos), or null
 * on any error, timeout or rate limit. Browser-safe: no node imports.
 * The request is shared by every caller with the same arguments. A caller's `signal` only stops it waiting (it then
 * gets null); the shared request keeps going for the others and ends on its own timeout.
 */
export function fetchLiveCommits(
  repos: string[],
  login: string,
  bannedWords: string[],
  signal?: AbortSignal,
): Promise<Commit[] | null> {
  const key = JSON.stringify([login, repos, bannedWords]);
  let request = shared.get(key);
  if (!request) {
    request = requestLiveCommits(repos, login, bannedWords);
    shared.set(key, request);
  }
  if (!signal) return request;
  if (signal.aborted) return Promise.resolve(null);
  const answer = request;
  return new Promise((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    void answer.then((commits) => {
      signal.removeEventListener("abort", onAbort);
      resolve(commits);
    });
  });
}

async function requestLiveCommits(repos: string[], login: string, bannedWords: string[]): Promise<Commit[] | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const pages = await Promise.all(
      repos.map(async (repo) => {
        const url = `${API}/repos/${login}/${repo}/commits?author=${login}&per_page=5`;
        const res = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/vnd.github+json" } });
        if (!res.ok) throw new Error(`GitHub ${res.status}`);
        const body: unknown = await res.json();
        if (!Array.isArray(body)) throw new Error("unexpected payload");
        return body.map((r) => toCommit(repo, r as RawCommit, bannedWords)).filter((c): c is Commit => c !== null);
      }),
    );
    return pages.flat().sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "always" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536000],
  ["month", 2592000],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 hours ago", "2 days ago"; "just now" for under a minute, and for a time in the future (a fast commit clock). */
export function relativeTime(iso: string, now: number): string {
  const secs = Math.round((Date.parse(iso) - now) / 1000);
  if (secs > -60) return "just now";
  const abs = -secs;
  for (const [unit, size] of UNITS) if (abs >= size) return rtf.format(Math.round(secs / size), unit);
  return "just now";
}
