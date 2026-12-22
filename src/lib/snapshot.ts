// The one shape for every GitHub number on the page. The build writes it, the daily job writes it, and the browser reads
// it back, so this file is the only gate: whatever does not pass parseSnapshot is ignored. Runs in Node and in the
// browser, so it has no dependencies.

/** Contributions from one start date to the snapshot's date or the end of the year; `n[i]` belongs to day `from + i`. */
export interface Period {
  total: number;
  commits: number;
  prs: number;
  issues: number;
  from: string;
  n: number[];
}
/** A pull request of mine that another project merged. */
export interface Merged {
  r: string;
  n: number;
  d: string;
  t: string;
  u: string;
}
export interface Snapshot {
  v: 1;
  at: string;
  /** "recent" (since RECENT_FROM) and one entry per year. */
  act: Record<string, Period>;
  merged: Merged[];
  stars: Record<string, number>;
  fin: { prs: number; releases: number; tag: string };
}

export const RECENT_FROM = "2026-09-01";
export const DATA_URL = "https://raw.githubusercontent.com/Aman4563/portfolio/data/github.json";
const DAY = 86_400_000;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown, max = 10_000_000): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
/** A real calendar day, written YYYY-MM-DD. */
const isDay = (v: unknown): v is string =>
  typeof v === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;

export const addDays = (day: string, i: number): string => new Date(Date.parse(day) + i * DAY).toISOString().slice(0, 10);
export const prUrl = (repo: string, n: number): string => `https://github.com/${repo}/pull/${n}`;

export function parseMerged(v: unknown): Merged | null {
  if (!isRec(v)) return null;
  const { r, n, d, t, u } = v;
  if (typeof r !== "string" || !REPO.test(r) || !isCount(n) || n === 0 || !isDay(d)) return null;
  if (typeof t !== "string" || t.trim() === "" || t.length > 300 || u !== prUrl(r, n)) return null;
  return { r, n, d, t, u };
}

function parsePeriod(key: string, v: unknown, lastDay: string): Period | null {
  if (!isRec(v) || !isDay(v.from) || !Array.isArray(v.n)) return null;
  const { total, commits, prs, issues, from, n } = v;
  if (from !== (key === "recent" ? RECENT_FROM : `${key}-01-01`)) return null;
  if (!isCount(total) || !isCount(commits) || !isCount(prs) || !isCount(issues)) return null;
  // Three years is far past what "recent" can hold, and stops a huge list from being drawn.
  if (n.length === 0 || n.length > 1100 || !n.every((x) => isCount(x, 100_000))) return null;
  const last = addDays(from, n.length - 1);
  if (last > lastDay || (key !== "recent" && !last.startsWith(key))) return null;
  if (n.reduce((a: number, x: number) => a + x, 0) !== total) return null;
  return { total, commits, prs, issues, from, n: [...n] };
}

/** The snapshot, rebuilt field by field, or null when anything about it is wrong. */
export function parseSnapshot(raw: unknown, now = Date.now()): Snapshot | null {
  if (!isRec(raw) || raw.v !== 1 || typeof raw.at !== "string") return null;
  const { at } = raw;
  const time = Date.parse(at);
  if (!/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(at) || Number.isNaN(time) || time > now + DAY) return null;
  if (!isRec(raw.act) || !Array.isArray(raw.merged) || !isRec(raw.stars) || !isRec(raw.fin)) return null;

  const lastDay = new Date(time + DAY).toISOString().slice(0, 10); // a day of grace for time zones ahead of UTC
  const act: Snapshot["act"] = {};
  for (const [key, value] of Object.entries(raw.act)) {
    if (key !== "recent" && !/^20\d\d$/.test(key)) return null;
    const p = parsePeriod(key, value, lastDay);
    if (!p) return null;
    act[key] = p;
  }
  if (!act.recent || Object.keys(act).length < 2) return null;

  const stars: Snapshot["stars"] = {};
  for (const [repo, count] of Object.entries(raw.stars)) {
    if (!REPO.test(repo) || !isCount(count)) return null;
    stars[repo] = count;
  }
  const merged: Merged[] = [];
  for (const m of raw.merged) {
    const ok = parseMerged(m);
    if (!ok || !Object.hasOwn(stars, ok.r)) return null;
    merged.push(ok);
  }
  if (merged.length === 0) return null;

  const { prs, releases, tag } = raw.fin;
  if (!isCount(prs) || !isCount(releases) || typeof tag !== "string" || !/^v\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(tag)) return null;
  return { v: 1, at, act, merged, stars, fin: { prs, releases, tag } };
}

/** The daily file wins only when it is valid and strictly newer than what the page was built with. */
export function newer(current: Snapshot, raw: unknown, now = Date.now()): Snapshot | null {
  const next = parseSnapshot(raw, now);
  return next && Date.parse(next.at) > Date.parse(current.at) ? next : null;
}

/** Period keys in the order the buttons show them: recent first, then the newest year. */
export const periodKeys = (s: Snapshot): string[] => [
  "recent",
  ...Object.keys(s.act)
    .filter((k) => k !== "recent")
    .sort((a, b) => Number(b) - Number(a)),
];

/** Contributions per calendar month, for the table behind the chart. */
export function byMonth(p: Period): [month: string, count: number][] {
  const out = new Map<string, number>();
  p.n.forEach((n, i) => {
    const m = addDays(p.from, i).slice(0, 7);
    out.set(m, (out.get(m) ?? 0) + n);
  });
  return [...out];
}

/** FNV-1a: lets the page recognise a word it must not show without carrying the word itself. */
export function wordHash(word: string): number {
  let h = 0x811c9dc5;
  for (const c of word.toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h;
}

/** Browser twin of isCopySafe (src/lib/copy.ts), working from hashes. */
export function hasSkipped(text: string, skip: ReadonlySet<number>): boolean {
  return (text.match(/[a-z]+/gi) ?? []).some((w) => skip.has(wordHash(w)) || skip.has(wordHash(w.replace(/s$/i, ""))));
}
