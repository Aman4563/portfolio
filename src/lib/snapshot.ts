// The one shape for every GitHub number on the page. The build writes it, the daily job writes it, and the browser reads
// it back, so this file is the only gate: whatever does not pass parseSnapshot is ignored. Runs in Node and in the
// browser, so it has no dependencies.

/** Contributions from one start date to the day they were read or the end of the year; `n[i]` belongs to day `from + i`. */
export interface Period {
  /** When GitHub gave these numbers. */
  at: string;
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
  /** The title as its author wrote it, or empty when it has a word the page leaves out. */
  t: string;
  u: string;
  /** GitHub's own number for the pull request. It stays when the repository is renamed. */
  id?: number;
  /** Lines added and removed. */
  a?: number;
  x?: number;
}
/** The parts beside the periods. "years" is the list of years, "stars" the oldest of the star counts. */
const PARTS = ["years", "merged", "stars", "prs", "release"] as const;
export type Part = (typeof PARTS)[number];
export interface Snapshot {
  v: 1;
  /** When the file was written. A part that could not be read that day is older: see `read` and Period.at. */
  at: string;
  /** When GitHub gave each part. */
  read: Record<Part, string>;
  /** "recent" (since RECENT_FROM) and one entry per year. */
  act: Record<string, Period>;
  merged: Merged[];
  stars: Record<string, number>;
  fin: { prs: number; releases: number; tag: string };
}

export const RECENT_FROM = "2026-09-01";
export const DATA_URL = "https://raw.githubusercontent.com/Aman4563/portfolio/data/github.json";
const DAY = 86_400_000;
/** How far ahead of the visitor's clock a file may be dated. */
const CLOCKS = 10 * 60_000;
/** A part older than this makes the daily run fail. */
export const STALE_DAYS = 7;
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

/** A moment in UTC, written as toISOString does; fractions may be missing. */
const isTime = (v: unknown): v is string =>
  typeof v === "string" && /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && !Number.isNaN(Date.parse(v));

/** The first day of "recent": September 2026, and once that is more than twelve months ago, twelve months back. */
export const recentFrom = (lastDay: string): string => {
  const year = addDays(lastDay, -364);
  return year > RECENT_FROM ? year : RECENT_FROM;
};
/** The calendar day in India, where the work is done and the page counts its days. */
export const indiaDay = (time: Date | string): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(time));
export const addDays = (day: string, i: number): string => new Date(Date.parse(day) + i * DAY).toISOString().slice(0, 10);
export const prUrl = (repo: string, n: number): string => `https://github.com/${repo}/pull/${n}`;

export function parseMerged(v: unknown): Merged | null {
  if (!isRec(v)) return null;
  const { r, n, d, t, u, id, a, x } = v;
  if (typeof r !== "string" || !REPO.test(r) || !isCount(n) || n === 0 || !isDay(d)) return null;
  if (typeof t !== "string" || (t !== "" && t.trim() === "") || t.length > 300 || u !== prUrl(r, n)) return null;
  for (const extra of [id, a, x]) if (extra !== undefined && !isCount(extra, Number.MAX_SAFE_INTEGER)) return null;
  return { r, n, d, t, u, ...(id === undefined ? {} : { id: id as number }), ...(a === undefined || x === undefined ? {} : { a: a as number, x: x as number }) };
}

function parsePeriod(key: string, v: unknown, written: number): Period | null {
  if (!isRec(v) || !isDay(v.from) || !Array.isArray(v.n)) return null;
  const { at, total, commits, prs, issues, from, n } = v;
  if (!isTime(at) || Date.parse(at) > written) return null;
  if (!isDay(from) || (key !== "recent" && from !== `${key}-01-01`)) return null;
  if (!isCount(total) || !isCount(commits) || !isCount(prs) || !isCount(issues)) return null;
  // Three years is far past what "recent" can hold, and stops a huge list from being drawn.
  if (n.length === 0 || n.length > 1100 || !n.every((x) => isCount(x, 100_000))) return null;
  const last = addDays(from, n.length - 1);
  if (key === "recent" && from !== recentFrom(last)) return null;
  if (last > indiaDay(at) || (key !== "recent" && !last.startsWith(key))) return null;
  if (n.reduce((a: number, x: number) => a + x, 0) !== total) return null;
  return { at, total, commits, prs, issues, from, n: [...n] };
}

/** The snapshot, rebuilt field by field, or null when anything about it is wrong. */
export function parseSnapshot(raw: unknown, now = Date.now()): Snapshot | null {
  if (!isRec(raw) || raw.v !== 1 || !isTime(raw.at)) return null;
  const { at } = raw;
  const time = Date.parse(at);
  if (time > now + CLOCKS) return null;
  if (!isRec(raw.act) || !Array.isArray(raw.merged) || !isRec(raw.stars) || !isRec(raw.fin) || !isRec(raw.read)) return null;

  const read = {} as Snapshot["read"];
  for (const k of PARTS) {
    const when = raw.read[k];
    if (!isTime(when) || Date.parse(when) > time) return null;
    read[k] = when;
  }
  const act: Snapshot["act"] = {};
  for (const [key, value] of Object.entries(raw.act)) {
    if (key !== "recent" && !/^20\d\d$/.test(key)) return null;
    const p = parsePeriod(key, value, time);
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
    if (!ok || ok.d > indiaDay(at)) return null;
    merged.push(ok);
  }
  if (merged.length === 0) return null;

  const { prs, releases, tag } = raw.fin;
  if (!isCount(prs) || !isCount(releases) || typeof tag !== "string" || !/^v\d{1,4}\.\d{1,4}\.\d{1,4}(-[0-9A-Za-z.-]{1,30})?$/.test(tag)) return null;
  return { v: 1, at, read, act, merged, stars, fin: { prs, releases, tag } };
}

const first = (dates: string[]): string => dates.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
/** The date of the oldest number on the page. With `live`, GitHub has just given the stars and fixes itself. */
export const oldest = (s: Snapshot, live = false): string =>
  first([...Object.values(s.act).map((p) => p.at), s.read.prs, s.read.release, ...(live ? [] : [s.read.merged, s.read.stars])]);
/** The parts GitHub has not given for more than a week. */
export const stale = (s: Snapshot, now = Date.now()): string[] =>
  [...Object.entries(s.act).map(([k, p]) => [k, p.at]), ...Object.entries(s.read)].filter(([, at]) => Date.parse(at) < now - STALE_DAYS * DAY).map(([k, at]) => `${k}, last read ${indiaDay(at)}`);

/** A count that dropped to nothing, or by more than a fifth: GitHub answered badly, it did not happen. */
export const fell = (before: number, after: number, keep = 0.8): boolean => (before > 0 && after === 0) || (before >= 20 && after < before * keep);

/** Merged fixes stay merged, so a list that lost more than half is a partial answer, however short it was. */
export const listFell = (before: number, after: number): boolean => fell(before, after) || after * 2 < before;

/** Why a period cannot follow the one before it, or an empty string. */
export function badPeriod(before: Period, after: Period): string {
  // Once the twelve months move, a page built long ago can see any total but none.
  if (fell(before.total, after.total, before.from === after.from ? 0.8 : 0)) return `total fell from ${before.total} to ${after.total}`;
  for (const k of ["commits", "prs", "issues"] as const) if (before.from === after.from && fell(before[k], after[k])) return `${k} fell from ${before[k]} to ${after[k]}`;
  return "";
}

/** Why a snapshot cannot follow the one before it, or an empty string. */
export function implausible(before: Snapshot, after: Snapshot): string {
  for (const [key, p] of Object.entries(before.act)) {
    if (!after.act[key]) return `${key} is missing`;
    const why = badPeriod(p, after.act[key]);
    if (why) return `${key}: ${why}`;
  }
  if (listFell(before.merged.length, after.merged.length)) return "merged fixes disappeared";
  for (const [repo, n] of Object.entries(before.stars)) if (Object.hasOwn(after.stars, repo) && fell(n, after.stars[repo])) return `stars of ${repo} fell`;
  for (const k of ["prs", "releases"] as const) if (fell(before.fin[k], after.fin[k])) return `finresearch ${k} fell`;
  return "";
}

/** The daily file wins only when it is valid, believable and strictly newer than what the page was built with. */
export function newer(current: Snapshot, raw: unknown, now = Date.now()): Snapshot | null {
  const next = parseSnapshot(raw, now);
  return next && Date.parse(next.at) > Date.parse(current.at) && !implausible(current, next) ? next : null;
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

/** Leaves out what the page does not show: repositories by owner or name, titles by word. */
export function shown<T extends Pick<Snapshot, "merged">>(s: T, skip: ReadonlySet<number>, owners: readonly string[]): T {
  const merged = s.merged.filter((m) => !ownerSkipped(m.r, owners) && !hasSkipped(m.r, skip)).map((m) => (hasSkipped(m.t, skip) ? { ...m, t: "" } : m));
  return { ...s, merged };
}
/** True when the repository's owner has one of these names in its own. */
export const ownerSkipped = (repo: string, owners: readonly string[]): boolean => {
  const owner = repo.split("/")[0].toLowerCase();
  return owners.some((o) => o !== "" && owner.includes(o.toLowerCase()));
};
