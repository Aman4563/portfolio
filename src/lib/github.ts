import { isCopySafeWith } from "./copy.ts";
import type { Commit, GithubSnapshot, Policy } from "./schema.ts";

const WINDOW_DAYS = 365;

const globToRegex = (g: string) =>
  new RegExp("^" + g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$", "i");

/** False for repos matching a policy.neverShow glob. Forks are dropped by the fetcher (API `fork`). */
export function isShownRepo(fullName: string, policy: Policy): boolean {
  const name = fullName.includes("/") ? fullName.slice(fullName.indexOf("/") + 1) : fullName;
  return !policy.neverShow.some((g) => globToRegex(g).test(fullName) || globToRegex(g).test(name));
}

/** The calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function dateInZone(instant: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    instant,
  );
}

function offsetMs(instant: Date, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(instant)
      .map((x) => [x.type, Number(x.value)]),
  );
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant at which a calendar date starts (00:00) in a time zone. */
export function startOfDay(date: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  let t = utc - offsetMs(new Date(utc), tz);
  t = utc - offsetMs(new Date(t), tz);
  return new Date(t);
}

/** The 365 calendar days ending on `until`'s date in `tz`, oldest first. */
export function windowDays(until: Date, tz: string): string[] {
  const [y, m, d] = dateInZone(until, tz).split("-").map(Number);
  const days: string[] = [];
  for (let i = WINDOW_DAYS - 1; i >= 0; i--) days.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  return days;
}

/** Start instant of the window; the fetch uses it as `since`. */
export function windowStart(until: Date, tz: string): Date {
  return startOfDay(windowDays(until, tz)[0], tz);
}

/** Commits whose date falls inside the window (same rule the heatmap uses). */
export function commitsInWindow(commits: Commit[], until: Date, tz: string): Commit[] {
  const days = new Set(windowDays(until, tz));
  return commits.filter((c) => days.has(dateInZone(new Date(c.date), tz)));
}

export function heatmap(commits: Commit[], until: Date, tz: string): { date: string; count: number }[] {
  const counts = new Map(windowDays(until, tz).map((d) => [d, 0]));
  for (const c of commits) {
    const k = dateInZone(new Date(c.date), tz);
    if (counts.has(k)) counts.set(k, counts.get(k)! + 1);
  }
  return [...counts].map(([date, count]) => ({ date, count }));
}

export function latestCommits(commits: Commit[], n: number): Commit[] {
  return commits
    .filter((c) => c.message !== null)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, n);
}

export function languageMix(repos: GithubSnapshot["repos"]): { language: string; share: number }[] {
  const bytes = new Map<string, number>();
  for (const r of Object.values(repos))
    for (const [l, n] of Object.entries(r.languages)) bytes.set(l, (bytes.get(l) ?? 0) + n);
  const sorted = [...bytes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = sorted.reduce((a, [, n]) => a + n, 0);
  if (total === 0) return [];
  const top = sorted.slice(0, 6).map(([language, n]) => ({ language, share: n / total }));
  const rest = sorted.slice(6).reduce((a, [, n]) => a + n, 0);
  return rest > 0 ? [...top, { language: "Other", share: rest / total }] : top;
}

const MERGE_NOISE = /^Merge (pull request|branch|remote-tracking branch|main|master)\b/i;

/** True for merge commits ("Merge pull request #1 ...", "Merge main into ...", "Merge branch ..."). */
export function isMergeNoise(message: string): boolean {
  return MERGE_NOISE.test(message.trim());
}

/** The commits worth listing in the feed: real message, copy-safe, not a merge. Newest first, at most n. Browser-safe. */
export function feedCommits(commits: Commit[], bannedWords: string[], n: number): Commit[] {
  return latestCommits(
    commits.filter((c) => c.message !== null && !isMergeNoise(c.message) && isCopySafeWith(c.message, bannedWords)),
    n,
  );
}
