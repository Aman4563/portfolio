import type { GithubSnapshot, RepoEntry, Resume } from "./schema.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Feb 2024" from "2024-02". */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Whole months from the start of "YYYY-MM" to `until` (UTC). */
function monthsSince(since: string, until: Date): number {
  const [sy, sm] = since.split("-").map(Number);
  return Math.max(0, until.getUTCFullYear() * 12 + until.getUTCMonth() - (sy * 12 + sm - 1));
}

/** Whole months from "YYYY-MM" to now (UTC), as "2 yr 10 mo". Browser-safe. */
export function durationLabel(since: string, now: Date): string {
  const total = monthsSince(since, now);
  return `${Math.floor(total / 12)} yr ${total % 12} mo`;
}

/** How many months a role lasted, both end months counted: "2024-02" to "2025-03" is 14. */
export function roleMonths(start: string, end: string): number {
  const [ey, em] = end.split("-").map(Number);
  return monthsSince(start, new Date(Date.UTC(ey, em, 1))); // the first day after the end month
}

/** "1 month", "14 months", "2 years", "2 years 5 months". */
export function durationWords(months: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (months < 24) return unit(months, "month");
  const rest = months % 12;
  return rest ? `${unit(Math.floor(months / 12), "year")} ${unit(rest, "month")}` : unit(months / 12, "year");
}

/** "98%", "$100K+" from a metric. */
export function metricFigure(m: Resume["metrics"][number]): string {
  return `${m.prefix ?? ""}${m.value}${m.suffix ?? ""}`;
}

/** The plain-text brief used by "Copy as text". `gh` is accepted for the shared signature. */
export function summaryText(resume: Resume, repos: RepoEntry[], _gh: GithubSnapshot, now: Date, origin = ""): string {
  const lines = [
    resume.name,
    `${resume.title}, ${resume.company.name} · ${resume.location}`,
    `Experience: since ${monthLabel(resume.company.start)} (${durationLabel(resume.company.start, now)})`,
    "",
    resume.brief.summary,
    "",
    "Core skills",
    ...resume.brief.coreSkills.map((s) => `- ${s}`),
    "",
    "Results at Ethara AI",
    ...resume.metrics.map((m) => `- ${metricFigure(m)} ${m.label}`),
    "",
    "Projects",
    ...repos.map((r) => `- ${r.title}: ${r.summary.split(/(?<=\.)\s/)[0]}`),
    "",
    "Links",
    `Email: ${resume.email}`,
    `LinkedIn: ${resume.linkedin}`,
    `GitHub: ${resume.github}`,
    `Resume: ${origin}${resume.resumePdf}`,
  ];
  return lines.join("\n");
}
