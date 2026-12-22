import { heatmap } from "./github.ts";
import { safeOpenSource } from "./opensource.ts";
import type { GithubSnapshot, Policy } from "./schema.ts";

const TZ = "Asia/Kolkata";

export interface PageSection {
  id: string;
  /** The rail's label. */
  label: string;
  /** The top bar's label; the intro has none. */
  nav?: string;
  /** 0 for the intro, then 1, 2… in page order: the rail number and the section's kicker number. */
  index: number;
}

/** Activity renders only when its 12-month heatmap window holds a commit. */
export function hasActivity(gh: Pick<GithubSnapshot, "commits" | "fetchedAt">): boolean {
  return heatmap(gh.commits, new Date(gh.fetchedAt), TZ).some((d) => d.count > 0);
}

/** Open source renders only when a merged external PR passes the copy filter. */
export function hasOpenSource(gh: Pick<GithubSnapshot, "externalPrs" | "openExternalPrs">, policy: Policy): boolean {
  return safeOpenSource(gh, policy).merged.length > 0;
}

/**
 * The sections the home page renders, in order and numbered without gaps. index.astro renders exactly these, and the
 * top bar, the rail and each section's kicker read their links and numbers from the same list, so none can point at a
 * section that is not there.
 */
export function pageSections(gh: GithubSnapshot, policy: Policy): PageSection[] {
  const all: (Omit<PageSection, "index"> & { show: boolean })[] = [
    { id: "intro", label: "Intro", show: true },
    { id: "runs", label: "Runs", nav: "Work", show: true },
    { id: "activity", label: "Activity", nav: "Activity", show: hasActivity(gh) },
    { id: "open-source", label: "Open source", nav: "Open source", show: hasOpenSource(gh, policy) },
    { id: "experience", label: "Experience", nav: "Experience", show: true },
    { id: "contact", label: "Contact", nav: "Contact", show: true },
  ];
  return all.filter((s) => s.show).map(({ show: _show, ...s }, index) => ({ ...s, index }));
}
