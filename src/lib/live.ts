// The per-visit check with the GitHub API: stars and newly merged fixes. No DOM here, so it is tested on its own.
import { fell, listFell, indiaDay, ownerSkipped, parseMerged, parseSnapshot, prUrl, shown, type Merged, type Snapshot } from "./snapshot.ts";

const API = "https://api.github.com/";
const LOGIN = "Aman4563";
/** GitHub allows a visitor 10 searches a minute: one finds the fixes, and at most this many ask for stars. */
const MAX_SEARCHES = 6;
/** The longest text of a search for stars. GitHub's documentation allows 256 characters without counting parts like
 * repo:a/b; counting them too stays on the safe side. */
const MAX_QUERY = 240;
/** Any other request counts towards 60 an hour. Only the lines of new fixes need one each, so a visit makes 11 requests at most. */
const MAX_LINES = 4;

export interface Live {
  /** When GitHub answered. */
  at: number;
  merged: Merged[];
  stars: Record<string, number>;
  /** True when every repository answered with its stars. */
  whole: boolean;
}

/** Checks what the API layer produced, fresh or from session storage. */
export function parseLive(raw: unknown, base: Snapshot, now = Date.now()): Live | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { at, merged, stars, whole } = raw as Record<string, unknown>;
  if (typeof at !== "number" || !(at <= now + 60_000)) return null;
  // The rest of the snapshot stays, so checking the whole of it, as if written now, checks these parts with the same rules.
  const s = parseSnapshot({ ...base, at: new Date(Math.max(now, Date.parse(base.at))).toISOString(), merged, stars }, Infinity);
  // Far fewer merged fixes than the page already shows means a partial answer.
  return s && !listFell(base.merged.length, s.merged.length) ? { at, merged: s.merged, stars: s.stars, whole: whole === true } : null;
}

export async function getJson(url: string, accept = "application/json"): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept }, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** The text of a search for these repositories. Without the last part GitHub leaves out forks. */
const starQuery = (repos: string[]): string => [...repos.map((r) => `repo:${r}`), "fork:true"].join("+");

/** The repositories in groups that one search each can ask for, in the same order. */
function searchGroups(repos: string[]): string[][] {
  const groups: string[][] = [];
  for (const r of repos) {
    const last = groups.at(-1);
    if (last && starQuery([...last, r]).length <= MAX_QUERY) last.push(r);
    else groups.push([r]);
  }
  return groups;
}

/** Asks the GitHub API for merged fixes and stars. Null when the list itself is missing, limited or
 * malformed. A repository that is missing or answers oddly, or a search for stars that is refused, keeps what the page
 * had and does not stop the others. */
export async function fetchLive(base: Snapshot, skip: ReadonlySet<number>, owners: readonly string[] = []): Promise<Live | null> {
  try {
    const api = (path: string) => getJson(API + path, "application/vnd.github+json") as Promise<any>;
    const found = await api(`search/issues?q=author:${LOGIN}+type:pr+is:merged+-user:${LOGIN}&per_page=100`);
    if (found.incomplete_results || !Array.isArray(found.items)) return null;
    const fixes = new Map(base.merged.map((m) => [m.id ?? m.u, m]));
    let read = 0;
    for (const i of found.items) {
      if (typeof i?.closed_at !== "string" || Number.isNaN(Date.parse(i.closed_at))) continue;
      const r = String(i.repository_url).replace(/^.*\/repos\//, "");
      const m = parseMerged({ r, n: i.number, d: indiaDay(i.closed_at), t: String(i.title).slice(0, 300), u: prUrl(r, Number(i.number)), id: i.id });
      if (!m || ownerSkipped(m.r, owners)) continue;
      read += 1;
      const old = fixes.get(m.id!) ?? fixes.get(m.u);
      if (old) fixes.delete(old.id ?? old.u);
      fixes.set(m.id ?? m.u, { ...old, ...m });
    }
    if (read === 0) return null;
    const { merged } = shown({ merged: [...fixes.values()].sort((a, b) => b.d.localeCompare(a.d)) }, skip, owners);
    const stars = { ...base.stars };
    const repos = [...new Set(merged.map((m) => m.r))];
    let answered = 0;
    // Lines changed never change after a merge, so only the newest fixes the page has not seen are asked for.
    const unknown = merged.filter((m) => m.a === undefined).slice(0, MAX_LINES);
    await Promise.allSettled([
      ...searchGroups(repos).slice(0, MAX_SEARCHES).map(async (group) => {
        const { items } = await api(`search/repositories?q=${starQuery(group)}&per_page=100`);
        const found = new Map<string, any>(items.map((i: any) => [String(i?.full_name).toLowerCase(), i?.stargazers_count]));
        for (const r of group) {
          const n = found.get(r.toLowerCase());
          if (!Number.isInteger(n) || n < 0 || fell(stars[r] ?? 0, n)) continue;
          stars[r] = n;
          answered += 1;
        }
      }),
      ...unknown.map(async (m) => {
        const { additions: a, deletions: x } = await api(`repos/${m.r}/pulls/${m.n}`);
        if (Number.isInteger(a) && Number.isInteger(x) && a >= 0 && x >= 0) Object.assign(m, { a, x });
      }),
    ]);
    return parseLive({ at: Date.now(), merged, stars, whole: answered === repos.length }, base);
  } catch {
    return null;
  }
}
