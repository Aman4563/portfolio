// The GitHub numbers on the page, in three layers. Each one falls back to the one before, silently:
//   1. the snapshot the page was built with (in the HTML);
//   2. the daily snapshot on the repository's `data` branch, when it is valid and newer;
//   3. stars and newly merged fixes from the GitHub API, once per browser session.
import { longDate, numbersFrom, stars as short } from "../lib/format.ts";
import { fetchLive, getJson, parseLive, type Live } from "../lib/live.ts";
import { DATA_URL, newer, oldest, parseSnapshot, shown, type Snapshot } from "../lib/snapshot.ts";
import { all, byId } from "./env.ts";
import { showSince } from "./since.ts";

const KEY = "github-live";

let current: Snapshot;
const listeners: (() => void)[] = [];
/** The snapshot in use. */
export const github = (): Snapshot => current;
/** Runs f whenever newer numbers arrive. */
export const onNumbers = (f: () => void): void => void listeners.push(f);

/** Writes every number and the date of the oldest; `checked` is when GitHub gave all the stars itself. Titles and names are set as text, never as HTML. */
function show(checked?: number) {
  for (const e of all(document, "[data-star]")) {
    const n = current.stars[e.dataset.star!];
    if (n !== undefined) e.textContent = `${short(n)} stars`;
  }
  for (const e of all(document, "[data-fin]")) e.textContent = String(current.fin[e.dataset.fin as keyof Snapshot["fin"]]);
  showSince(current);
  const when = checked === undefined ? "" : Date.now() - checked < 600_000 ? "just now" : `on ${longDate(new Date(checked).toISOString())}`;
  const text = when ? `Stars and merged fixes checked ${when}. Other ${numbersFrom(oldest(current, true))}` : numbersFrom(oldest(current));
  for (const e of all(document, "[data-counted]")) e.textContent = text;
  listeners.forEach((f) => f());
}

/** Layer 1. The page already shows these numbers; this only reads them for the chart. */
export function readBuilt(): void {
  const s = parseSnapshot(JSON.parse(byId("github-data").textContent!), Infinity);
  if (!s) throw new Error("the page has no GitHub data");
  current = s;
  for (const e of all(document, "[data-counted]")) e.textContent = numbersFrom(oldest(s)); // a visitor's calendar may be behind the build's
}

/** Layers 2 and 3. Text from either goes through the same filter as the build's. */
export async function refresh(): Promise<void> {
  const { skip, owners } = byId("since").dataset;
  const left = [new Set(skip!.split(" ").filter(Boolean).map(Number)), owners!.split(" ").filter(Boolean)] as const;
  try {
    const next = newer(current, await getJson(DATA_URL));
    if (next) {
      current = shown(next, ...left);
      show();
    }
  } catch {
    // No daily file, or no network: the built numbers stay.
  }
  let live: Live | null = null;
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved !== null) {
      live = parseLive(JSON.parse(saved), current);
      // The daily file may have been written since: its fixes and stars are then the newer ones.
      if (live && live.at < Math.max(Date.parse(current.read.merged), Date.parse(current.read.stars))) live = null;
    } else {
      sessionStorage.setItem(KEY, "null"); // one try per session, whatever comes back
      live = await fetchLive(current, ...left);
      if (live) sessionStorage.setItem(KEY, JSON.stringify(live));
    }
  } catch {
    // Storage is blocked: leave the API alone, or every page view would ask it again.
  }
  if (live) {
    current = shown({ ...current, merged: live.merged, stars: live.stars }, ...left);
    show(live.whole ? live.at : undefined);
  }
}
