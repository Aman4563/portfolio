// The "More merged fixes" list: fills it again when newer fixes arrive, with their number above the cards, and opens the
// rest behind its button.
import { FIRST, fixesLine, mergedSince, moreLabel } from "../lib/since.ts";
import type { Snapshot } from "../lib/snapshot.ts";
import { all, byId, one } from "./env.ts";

const box = byId("since");
const list = byId("since-list");
const button = one<HTMLButtonElement>(box, "button");

function label() {
  const open = box.classList.contains("all");
  button.setAttribute("aria-expanded", String(open));
  button.textContent = open ? "Show fewer" : moreLabel(list.children.length);
}

/** Titles and names are set as text, never as HTML. */
export function showSince(s: Snapshot): void {
  const cards = all<HTMLAnchorElement>(document, ".ofx a");
  const carded = {
    urls: new Set(cards.map((a) => a.href)),
    ids: new Set(cards.map((a) => Number(a.dataset.id))),
    names: new Map(all(document, ".ofx article").map((e) => [e.dataset.repo!, one(e, "h3").textContent!])),
  };
  const rows = mergedSince(s, carded);
  one(document, "[data-fixes]").textContent = fixesLine(s, carded);
  const blank = one<HTMLTemplateElement>(box, "template").content;
  list.replaceChildren(
    ...rows.map((row) => {
      const item = blank.cloneNode(true) as DocumentFragment;
      for (const k of ["name", "title", "size", "where"] as const) item.querySelector(`[data-row="${k}"]`)!.textContent = row[k];
      item.querySelector("a")!.href = row.url;
      return item;
    }),
  );
  box.hidden = rows.length === 0;
  button.hidden = rows.length <= FIRST;
  label();
}

export function since(): void {
  button.addEventListener("click", () => {
    box.classList.toggle("all");
    label();
  });
}
