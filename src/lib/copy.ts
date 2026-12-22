import type { Policy } from "./schema.ts";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when text contains none of the banned words (whole word, case-insensitive). Browser-safe. */
export function isCopySafeWith(text: string, bannedWords: string[]): boolean {
  if (bannedWords.length === 0) return true;
  const re = new RegExp(`\\b(?:${bannedWords.map(escape).join("|")})s?(?![a-z])`, "i");
  return !re.test(text);
}

/** True when text contains none of the banned brand names (whole word, case-insensitive). */
export function isCopySafe(text: string, policy: Policy): boolean {
  return isCopySafeWith(text, policy.bannedWords);
}

/** Cuts to at most `max` characters, ending in "…" when it cuts. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)) + "…";
}
