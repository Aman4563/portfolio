import type { GithubSnapshot, RepoEntry, Resume } from "./schema.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Feb 2024" from "2024-02". */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Whole months from "YYYY-MM" to now (UTC), as "2 yr 10 mo". Browser-safe. */
export function durationLabel(since: string, now: Date): string {
  const [sy, sm] = since.split("-").map(Number);
  const total = Math.max(0, now.getUTCFullYear() * 12 + now.getUTCMonth() - (sy * 12 + sm - 1));
  return `${Math.floor(total / 12)} yr ${total % 12} mo`;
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
