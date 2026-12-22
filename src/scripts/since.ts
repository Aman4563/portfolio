// The "Merged since" list: fills it again when newer fixes arrive, and opens the rest behind its button.
import { FIRST, mergedSince, moreLabel } from "../lib/since.ts";
import type { Merged } from "../lib/snapshot.ts";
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
export function showSince(merged: readonly Merged[]): void {
  const carded = new Set(all<HTMLAnchorElement>(document, ".ofx a").map((a) => a.href));
  const rows = mergedSince(merged, carded);
  const blank = one<HTMLTemplateElement>(box, "template").content;
  list.replaceChildren(
    ...rows.map((row) => {
      const item = blank.cloneNode(true) as DocumentFragment;
      for (const k of ["name", "title", "where"] as const) item.querySelector(`[data-k="${k}"]`)!.textContent = row[k];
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
