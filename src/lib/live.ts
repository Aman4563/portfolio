// The per-visit check with the GitHub API: stars and newly merged fixes. No DOM here, so it is tested on its own.
import { hasSkipped, parseMerged, parseSnapshot, prUrl, type Merged, type Snapshot } from "./snapshot.ts";

const API = "https://api.github.com/";
const LOGIN = "Aman4563";
const MAX_REPOS = 12;

export interface Live {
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

export async function getJson(url: string, accept = "application/json"): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept }, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Asks the GitHub API for merged fixes and stars. Null when anything is missing, limited or malformed. */
export async function fetchLive(base: Snapshot, skip: ReadonlySet<number>): Promise<Live | null> {
  try {
    const api = (path: string) => getJson(API + path, "application/vnd.github+json") as Promise<any>;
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
