import type { GithubSnapshot, RepoEntry } from "./schema.ts";

export const STATUS_LABEL: Record<RepoEntry["status"], string> = {
  live: "live",
  shipped: "shipped",
  "in-progress": "in progress",
};

/** "agentic-ai" -> "Agentic AI", "genai" -> "GenAI", "web" -> "Web". */
export function topicLabel(topic: string): string {
  const t = topic === "genai" ? "GenAI" : topic.replace(/-ai$/, " AI");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export const fmt = (n: number): string => n.toLocaleString("en-US");

export interface RepoRow {
  name: string;
  title: string;
  topic: string;
  topicLabel: string;
  status: RepoEntry["status"];
  live: boolean;
  codeUrl: string;
  commits?: number;
  prs?: number;
  release?: string;
}

export function repoRows(repos: RepoEntry[], gh: GithubSnapshot): RepoRow[] {
  return repos.map((r) => {
    const s = gh.repos[r.name];
    return {
      name: r.name,
      title: r.title,
      topic: r.topic,
      topicLabel: topicLabel(r.topic),
      status: r.status,
      live: !!r.live,
      codeUrl: `https://github.com/${gh.login}/${r.name}`,
      commits: s?.commitsTotal,
      prs: s?.mergedPrs,
      release: s?.releases.latest?.tag,
    };
  });
}
