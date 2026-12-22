// The GitHub numbers on the page, in three layers. Each one falls back to the one before, silently:
//   1. the snapshot the page was built with (in the HTML);
//   2. the daily snapshot on the repository's `data` branch, when it is valid and newer;
//   3. stars and newly merged fixes from the GitHub API, once per browser session.
import { longDate, numbersFrom, stars as short } from "../lib/format.ts";
import { fetchLive, getJson, parseLive, type Live } from "../lib/live.ts";
import { DATA_URL, newer, parseSnapshot, type Snapshot } from "../lib/snapshot.ts";
import { all, byId, one } from "./env.ts";

const KEY = "github-live";

let current: Snapshot;
const listeners: (() => void)[] = [];
/** The snapshot in use. */
export const github = (): Snapshot => current;
/** Runs f whenever newer numbers arrive. */
export const onNumbers = (f: () => void): void => void listeners.push(f);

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
    const next = newer(current, await getJson(DATA_URL));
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
