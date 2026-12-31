// Dates and numbers as the page writes them. Shared by the HTML build and the browser, so both say the same thing.
import type { Project } from "./schema.ts";
import { RECENT_FROM, type Period } from "./snapshot.ts";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "22 December 2026", on Gurugram's calendar for a timestamp. */
export const longDate = (s: string): string =>
  new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: s.length === 10 ? "UTC" : "Asia/Kolkata" });
/** "22 December" */
export const shortDate = (day: string): string =>
  new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
/** "2025-04" becomes "April 2025"; no month means the role is current. */
export const monthYear = (m: string | null): string => (m ? `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : "now");
export const thousands = (n: number): string => n.toLocaleString("en-US");
export const plural = (n: number, word: string): string => (n === 1 ? word : `${word}s`);
/** 980 stays 980 below 950; 2997 becomes "3k", 1520 becomes "1.5k". */
export const stars = (n: number): string => (n < 950 ? String(n) : `${(n / 1000).toFixed(n < 9950 && Math.round(n / 100) % 10 ? 1 : 0)}k`);

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven"];
/** What the project cards add up to: "Three tools I designed and built, two more in development, and two studies I ran." */
export function projectsLine(projects: Pick<Project, "kind" | "status">[]): string {
  const count = (kind: Project["kind"], going: boolean) => projects.filter((p) => p.kind === kind && (p.status === "In development") === going).length;
  const tools = count("tool", false);
  const parts = ([
    [tools, (n) => `${plural(n, "tool")} I designed and built`],
    [count("tool", true), (n) => `${tools ? "more" : plural(n, "tool")} in development`],
    [count("study", false), (n) => `${n === 1 ? "study" : "studies"} I ran`],
    [count("study", true), (n) => `${n === 1 ? "study" : "studies"} in development`],
  ] satisfies [number, (n: number) => string][])
    .filter(([n]) => n > 0)
    .map(([n, words]) => `${WORDS[n] ?? n} ${words(n)}`);
  const text = [...parts.slice(0, -1), `${parts.length > 1 ? "and " : ""}${parts.at(-1)}`].join(", ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

const sinceSeptember = (p: Period): boolean => p.from === RECENT_FROM;
export const periodLabel = (key: string, p: Period): string => (key !== "recent" ? key : sinceSeptember(p) ? "Since September" : "Last 12 months");
/** The four figures above the chart. */
export const periodTotals = (key: string, p: Period): [number, string][] => [
  [p.total, `${plural(p.total, "contribution")}${key !== "recent" ? ` in ${key}` : sinceSeptember(p) ? " since September" : " in the last 12 months"}`],
  [p.commits, plural(p.commits, "commit")],
  [p.prs, plural(p.prs, "pull request")],
  [p.issues, plural(p.issues, "issue")],
];
/** GitHub counts work in private repositories but does not say what it was. */
export const onlyTotal = (p: Period): boolean => p.total > 0 && p.commits + p.prs + p.issues === 0;
export const ONLY_TOTAL = "GitHub gives only the total for this period.";
export const monthLabel = (m: string): string => `${MONTHS[Number(m.slice(5)) - 1].slice(0, 3)} ${m.slice(0, 4)}`;
/** The day a number was read, and never a day after today, whatever a clock somewhere says. */
const readOn = (at: string): string => longDate(new Date(Math.min(Date.parse(at), Date.now())).toISOString());
export const numbersFrom = (at: string): string => `GitHub numbers from ${readOn(at)}.`;
export const chartNote = (at: string, by: "week" | "day", marked: boolean): string =>
  `Public GitHub count on ${readOn(at)}. One block per ${by}, to scale.${marked ? " Orange marks when a fix was merged into someone else’s project." : ""}`;
