import { isCopySafe } from "./copy.ts";
import type { GithubSnapshot, Policy } from "./schema.ts";

/** Merged and open external PRs whose repo name and title (both written by other people) pass the copy policy. */
export function safeOpenSource(gh: Pick<GithubSnapshot, "externalPrs" | "openExternalPrs">, policy: Policy) {
  const safe = (p: { repo: string; title: string }) => isCopySafe(`${p.repo} ${p.title}`, policy);
  return { merged: gh.externalPrs.filter(safe), open: gh.openExternalPrs.filter(safe) };
}
