import { relativeTime } from "./live.ts";

/** Switches every `time[data-relative]` from its absolute server-rendered date to "3 hours ago". */
export function applyRelativeTimes(root: ParentNode, now: number = Date.now()): void {
  for (const el of root.querySelectorAll<HTMLTimeElement>("time[data-relative]")) {
    const iso = el.getAttribute("datetime");
    if (iso && Number.isFinite(Date.parse(iso))) el.textContent = relativeTime(iso, now);
  }
}
