// Fixes merged after the cards were written, as the page lists them. Shared by the HTML build and the browser.
import { longDate, stars as short, thousands } from "./format.ts";
import type { Merged, Snapshot } from "./snapshot.ts";

/** How many show before the button. */
export const FIRST = 4;
const TAG = /^\[[^\]]{1,40}\]\s*/;
const TYPE = /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([^)]{1,60}\))?!?:\s*/i;

/** Drops a leading "[tag]" and "type(scope):". The rest stays as its author wrote it. */
export function cleanTitle(t: string): string {
  const whole = t.trim();
  return whole.replace(TAG, "").replace(TYPE, "").trim() || whole;
}

export interface Row {
  name: string;
  /** What the repository says about itself, when it says something. */
  about: string;
  title: string;
  /** Stars and lines changed, when they are known. */
  size: string;
  where: string;
  url: string;
}
/** The pull requests that have a card. Their numbers on GitHub outlive a renamed repository; the address does not. */
export interface Carded {
  ids: ReadonlySet<number>;
  urls: ReadonlySet<string>;
}
const lines = (m: Merged): string[] => (m.a === undefined || m.x === undefined ? [] : [`${thousands(m.a)} ${m.a === 1 ? "line" : "lines"} added, ${thousands(m.x)} removed`]);

/** Newest first, without the ones that have a card. */
export const mergedSince = (s: Pick<Snapshot, "merged" | "stars" | "about">, carded: Carded): Row[] =>
  s.merged
    .filter((m) => !carded.urls.has(m.u) && !(m.id !== undefined && carded.ids.has(m.id)))
    .sort((a, b) => b.d.localeCompare(a.d))
    .map((m) => ({
      name: m.r.split("/")[1],
      about: (m.t && s.about[m.r]) || "",
      title: cleanTitle(m.t) || "Read the change",
      // Without its title a row is the name, the date and the link.
      size: !m.t ? "" : [...(s.stars[m.r] ? [`${short(s.stars[m.r])} stars`] : []), ...lines(m)].join(", "),
      where: `${m.r}, ${longDate(m.d)}`,
      url: m.u,
    }));
export const moreLabel = (rows: number): string => `Show ${rows - FIRST} more`;
