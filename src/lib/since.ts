// Fixes merged after the cards were written, as the page lists them. Shared by the HTML build and the browser.
import { longDate } from "./format.ts";
import type { Merged } from "./snapshot.ts";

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
  title: string;
  where: string;
  url: string;
}
/** Newest first, without the ones that have a card. */
export const mergedSince = (merged: readonly Merged[], carded: ReadonlySet<string>): Row[] =>
  merged
    .filter((m) => !carded.has(m.u))
    .sort((a, b) => b.d.localeCompare(a.d))
    .map((m) => ({ name: m.r.split("/")[1], title: cleanTitle(m.t), where: `${m.r}, ${longDate(m.d)}`, url: m.u }));
export const moreLabel = (rows: number): string => `Show ${rows - FIRST} more`;
