// The GitHub numbers on the page, in three layers. Each one falls back to the one before, silently:
//   1. the snapshot the page was built with (in the HTML);
//   2. the daily snapshot on the repository's `data` branch, when it is valid and newer;
//   3. stars and newly merged fixes from the GitHub API, once per browser session.
import { longDate, numbersFrom, stars as short } from "../lib/format.ts";
import { DATA_URL, hasSkipped, newer, parseMerged, parseSnapshot, prUrl, type Merged, type Snapshot } from "../lib/snapshot.ts";
import { all, byId, one } from "./env.ts";

const API = "https://api.github.com/";
const KEY = "github-live";
const LOGIN = "Aman4563";
const MAX_REPOS = 12;

let current: Snapshot;
const listeners: (() => void)[] = [];
/** The snapshot in use. */
export const github = (): Snapshot => current;
/** Runs f whenever newer numbers arrive. */
export const onNumbers = (f: () => void): void => void listeners.push(f);

interface Live {
  /** When GitHub answered. */
  at: number;
  merged: Merged[];
  stars: Record<string, number>;
}

/** Checks what the API layer produced, fresh or from session storage. */
export function parseLive(raw: unknown, base: Snapshot, now = Date.now()): Live | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { at, merged, stars } = raw as Record<string, unknown>;
  if (typeof at !== "number" || !(at <= now + 60_000)) return null;
  // The rest of the snapshot stays, so checking the whole of it checks these parts with the same rules.
  const s = parseSnapshot({ ...base, merged, stars }, now);
  // Fewer merged fixes than the page already shows means a partial answer.
  return s && s.merged.length >= base.merged.length ? { at, merged: s.merged, stars: s.stars } : null;
}

async function json(url: string, accept = "application/json"): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept }, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Asks the GitHub API for merged fixes and stars. Null when anything is missing, limited or malformed. */
export async function fetchLive(base: Snapshot, skip: ReadonlySet<number>): Promise<Live | null> {
  try {
    const api = (path: string) => json(API + path, "application/vnd.github+json") as Promise<any>;
    const found = await api(`search/issues?q=author:${LOGIN}+type:pr+is:merged+-user:${LOGIN}&per_page=100`);
    if (found.incomplete_results || !Array.isArray(found.items)) return null;
    const merged: Merged[] = [];
    for (const i of found.items) {
      const r = String(i.repository_url).replace(/^.*\/repos\//, "");
      const m = parseMerged({ r, n: i.number, d: String(i.closed_at).slice(0, 10), t: i.title, u: prUrl(r, Number(i.number)) });
      if (m && !hasSkipped(`${m.r} ${m.t}`, skip)) merged.push(m);
    }
    const repos = [...new Set(merged.map((m) => m.r))];
    const stars: Record<string, number> = {};
    // Repositories past the limit keep the count they have, or are left out with their fixes.
    for (const r of repos.slice(MAX_REPOS)) if (Object.hasOwn(base.stars, r)) stars[r] = base.stars[r];
    await Promise.all(repos.slice(0, MAX_REPOS).map(async (r) => (stars[r] = (await api(`repos/${r}`)).stargazers_count)));
    return parseLive({ at: Date.now(), merged: merged.filter((m) => Object.hasOwn(stars, m.r)), stars }, base);
  } catch {
    return null;
  }
}

/** Writes every number and the date they are from. Titles and names are set as text, never as HTML. */
function show(checked?: number) {
  for (const e of all(document, "[data-star]")) {
    const n = current.stars[e.dataset.star!];
    if (n !== undefined) e.textContent = `${short(n)} stars`;
  }
  for (const e of all(document, "[data-fin]")) e.textContent = String(current.fin[e.dataset.fin as keyof Snapshot["fin"]]);
  const list = one(document, ".more");
  const written = new Set(all<HTMLAnchorElement>(document, ".ofx a").map((a) => a.href));
  const rest = current.merged.filter((m) => !written.has(m.u));
  list.hidden = rest.length === 0;
  list.replaceChildren(
    ...rest.map((m) => {
      const item = document.createElement("li");
      const a = document.createElement("a");
      a.href = m.u;
      a.textContent = m.t;
      item.append(a, ` ${m.r}, ${longDate(m.d)}`);
      return item;
    }),
  );
  const when = checked === undefined ? "" : Date.now() - checked < 600_000 ? "just now" : `on ${longDate(new Date(checked).toISOString())}`;
  const text = when ? `GitHub numbers checked ${when}. Contributions counted on ${longDate(current.at)}.` : numbersFrom(current.at);
  for (const e of all(document, "[data-at]")) e.textContent = text;
  listeners.forEach((f) => f());
}

/** Layer 1. The page already shows these numbers; this only reads them for the chart. */
export function readBuilt(): void {
  const s = parseSnapshot(JSON.parse(byId("github-data").textContent!), Infinity);
  if (!s) throw new Error("the page has no GitHub data");
  current = s;
}

/** Layers 2 and 3. */
export async function refresh(): Promise<void> {
  try {
    const next = newer(current, await json(DATA_URL));
    if (next) {
      current = next;
      show();
    }
  } catch {
    // No daily file, or no network: the built numbers stay.
  }
  let live: Live | null = null;
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved !== null) live = parseLive(JSON.parse(saved), current);
    else {
      sessionStorage.setItem(KEY, "null"); // one try per session, whatever comes back
      live = await fetchLive(current, new Set(one(document, ".more").dataset.skip!.split(" ").map(Number)));
      if (live) sessionStorage.setItem(KEY, JSON.stringify(live));
    }
  } catch {
    // Storage is blocked: leave the API alone, or every page view would ask it again.
  }
  if (live) {
    current = { ...current, merged: live.merged, stars: live.stars };
    show(live.at);
  }
}
