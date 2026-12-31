// Fixes merged after the cards were written, as the page lists them. Shared by the HTML build and the browser.
import { longDate, plural, stars as short, thousands } from "./format.ts";
import type { Merged, Snapshot } from "./snapshot.ts";

/** How many show before the button. */
export const FIRST = 4;
const TAG = /^\[[^\]]{1,40}\]\s*/;
const TYPE = /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([^)]{1,60}\))?!?:\s*/i;

const SCOPE = /^[\w./@-]{1,60}:\s+/;
/** A name from code keeps its small first letter: get_name, parse(), iOS. */
const CODE = /^[a-z]\S*[A-Z_.(/]/;

/** Drops a leading "[tag]", "type(scope):" or "scope:", and starts with a capital. The rest stays as its author wrote it. */
export function cleanTitle(t: string): string {
  const whole = t.trim();
  const text = whole.replace(TAG, "").replace(TYPE, "").replace(SCOPE, "").trim() || whole;
  return CODE.test(text) ? text : text[0]?.toUpperCase() + text.slice(1);
}

export interface Row {
  name: string;
  title: string;
  /** Stars and lines changed. Each is given on every row, or on none. */
  size: string;
  where: string;
  url: string;
}
/** The pull requests that have a card. Their numbers on GitHub outlive a renamed repository; the address does not. */
export interface Carded {
  ids: ReadonlySet<number>;
  urls: ReadonlySet<string>;
  /** What their cards call the repositories, so a later fix to one of them has the same name. */
  names: ReadonlyMap<string, string>;
}
const lines = (m: Merged) => m.a !== undefined && m.x !== undefined && `${thousands(m.a)} ${plural(m.a, "line")} added, ${thousands(m.x)} removed`;

const hasCard = (m: Merged, carded: Carded): boolean => carded.urls.has(m.u) || (m.id !== undefined && carded.ids.has(m.id));

/** "24 fixes merged in 17 projects.": the cards and the list below them, counted together. */
export function fixesLine(s: Pick<Snapshot, "merged">, carded: Carded): string {
  const listed = s.merged.filter((m) => !hasCard(m, carded)).length;
  const projects = new Set(s.merged.map((m) => m.r));
  // A card stays on the page when the data has lost its fix, so it still counts.
  if (s.merged.length - listed < carded.urls.size) for (const r of carded.names.keys()) projects.add(r);
  const fixes = listed + carded.urls.size;
  return `${fixes} ${fixes === 1 ? "fix" : "fixes"} merged in ${projects.size} ${plural(projects.size, "project")}.`;
}

/** Newest first, without the ones that have a card. */
export function mergedSince(s: Pick<Snapshot, "merged" | "stars">, carded: Carded): Row[] {
  const list = s.merged.filter((m) => !hasCard(m, carded)).sort((a, b) => b.d.localeCompare(a.d));
  const liked = (m: Merged) => s.stars[m.r] !== undefined && `${short(s.stars[m.r])} ${plural(s.stars[m.r], "star")}`;
  const facts = [liked, lines].filter((fact) => list.every(fact));
  return list.map((m) => ({
      name: carded.names.get(m.r) ?? m.r.split("/")[1],
      title: m.t ? cleanTitle(m.t) : "Read the change",
      size: facts.map((fact) => fact(m)).join(", "),
      where: `${m.r}, ${longDate(m.d)}`,
      url: m.u,
    }));
}
export const moreLabel = (rows: number): string => `Show ${rows - FIRST} more`;
