import { isCopySafe } from "./copy.ts";
import type { GithubSnapshot, Policy } from "./schema.ts";

/** Merged and open external PRs whose titles (written by other people) pass the copy policy. */
export function safeOpenSource(gh: Pick<GithubSnapshot, "externalPrs" | "openExternalPrs">, policy: Policy) {
  return {
    merged: gh.externalPrs.filter((p) => isCopySafe(p.title, policy)),
    open: gh.openExternalPrs.filter((p) => isCopySafe(p.title, policy)),
  };
}
