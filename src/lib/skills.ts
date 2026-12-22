import type { Skills } from "./schema.ts";

export interface Word {
  name: string;
  area: number;
  used?: Record<string, string>;
  /** How many places it was used: sets the size of the word. */
  size: number;
}
/** Every skill as one list, most used first. The order inside a size follows content/skills.json. */
export const words = (s: Skills): Word[] =>
  s.areas
    .flatMap((a, area) => a.skills.map((k) => ({ name: k.name, area, used: k.used, size: k.used ? Object.keys(k.used).length : 0 })))
    .sort((a, b) => b.size - a.size);
