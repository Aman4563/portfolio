import type { Policy } from "./schema.ts";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when text contains none of the banned brand names (whole word, case-insensitive). */
export function isCopySafe(text: string, policy: Policy): boolean {
  if (policy.bannedWords.length === 0) return true;
  const re = new RegExp(`\\b(?:${policy.bannedWords.map(escape).join("|")})s?(?![a-z])`, "i");
  return !re.test(text);
}

/** Cuts to at most `max` characters, ending in "…" when it cuts. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)) + "…";
}
