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

/**
 * Newest commits across the given repos (callers pass only allowlisted repos), or null
 * on any error, timeout or rate limit. Browser-safe: no node imports.
 */
export async function fetchLiveCommits(
  repos: string[],
  login: string,
  bannedWords: string[],
  signal?: AbortSignal,
): Promise<Commit[] | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  const onAbort = () => ctl.abort();
  if (signal?.aborted) ctl.abort();
  signal?.addEventListener("abort", onAbort);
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
    signal?.removeEventListener("abort", onAbort);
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

/** "3 hours ago", "2 days ago", "just now" for under a minute. */
export function relativeTime(iso: string, now: number): string {
  const secs = Math.round((Date.parse(iso) - now) / 1000);
  const abs = Math.abs(secs);
  if (abs < 60) return "just now";
  for (const [unit, size] of UNITS) if (abs >= size) return rtf.format(Math.round(secs / size), unit);
  return "just now";
}
