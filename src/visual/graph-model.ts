// The hero's run graph, built from the content files at build time. Every node and edge is a real thing or relation:
//   nodes: the owner, each allowlisted repo (content/repos.json) and each external repo with a merged PR
//          (data/github.json, after the copy policy, the same filter as the Open source section);
//   edges: owner -> repo ("owns"), owner -> external repo ("merged"), and repo ~ repo where both list the same stack
//          tag or topic ("shares"; a trailing version is ignored, so "React 19" and "React" match).
// Browser-safe (no zod, no fs): the build passes in the parsed files.
import { isCopySafe } from "../lib/copy.ts";
import type { GithubSnapshot, Policy, RepoEntry } from "../lib/schema.ts";

export type NodeKind = "owner" | "repo" | "ext";
export type EdgeKind = "owns" | "merged" | "shares";

export interface GraphNode {
  id: string;
  kind: NodeKind;
  /** Full name: the login, the repo name, or owner/repo for an external repo. */
  label: string;
  /** The two lines drawn beside the node. */
  line1: string;
  line2: string;
  /** What the node's size follows: total commits (repo), merged PRs (external), commits in 12 months (owner). */
  value: number;
  /** Radius in layout units, from `value`. */
  r: number;
  /** The readout's lines, every number from the data files. */
  kicker: string;
  facts: string[];
  detail: string;
  href: string;
  /** Opens in a new tab (GitHub), as opposed to an in-page jump. */
  external: boolean;
  /** For a repo node: the run tile to scroll to. */
  repo?: string;
}

export interface GraphEdge {
  id: string;
  kind: EdgeKind;
  a: string;
  b: string;
  /** The shared stack tags or topic of a "shares" edge, as written in the first repo. */
  tags: string[];
  /** Relative pulse rate: log(1 + commits in the last 12 months) for "owns", log(1 + merged PRs) for "merged". */
  weight: number;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const fmt = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

/** A stack tag without its trailing version, lower-cased: "React 19" -> "react", "Python 3.12" -> "python". */
export function stackKey(tag: string): string {
  const t = tag.trim().toLowerCase();
  const bare = t.replace(/\s+v?\d+(\.\d+)*$/, "");
  return bare || t;
}

/**
 * Size scale. Repos follow total commits on a square-root scale (1,806 against 1 would vanish on a linear one) with a
 * floor, so a one-commit repo is still a visible dot; external repos follow their merged PR count; the owner is fixed.
 */
export function nodeRadius(kind: NodeKind, value: number, max: number): number {
  if (kind === "owner") return 11;
  if (kind === "ext") return Math.min(9, 5 + 1.5 * Math.max(0, value - 1));
  return 4 + 11 * Math.sqrt(max > 0 ? Math.max(0, value) / max : 0);
}

/** "agentic-ai" -> "agentic ai". */
const topicText = (t: string) => t.replace(/-/g, " ");

export function buildGraph(repos: RepoEntry[], gh: GithubSnapshot, policy: Policy): Graph {
  const all = Object.values(gh.repos);
  const commits12 = all.reduce((a, r) => a + r.commitsLastYear, 0);
  const merged = gh.externalPrs.filter((p) => isCopySafe(`${p.repo} ${p.title}`, policy));
  const mergedTotal = all.reduce((a, r) => a + r.mergedPrs, 0) + gh.externalPrs.length;
  const extRepos = [...new Set(merged.map((p) => p.repo))];

  const owner: GraphNode = {
    id: "owner",
    kind: "owner",
    label: gh.login,
    line1: gh.login,
    line2: `${fmt(commits12)} commits · 12 mo`,
    value: commits12,
    r: nodeRadius("owner", commits12, 0),
    kicker: "Owner",
    facts: [`${fmt(commits12)} commits in the last 12 months`, `${fmt(mergedTotal)} merged pull requests`],
    detail: `${plural(repos.length, "repository", "repositories")} here · ${plural(extRepos.length, "upstream project", "upstream projects")}`,
    href: `https://github.com/${gh.login}`,
    external: true,
  };

  const maxCommits = Math.max(0, ...repos.map((r) => gh.repos[r.name]?.commitsTotal ?? 0));
  const repoNodes: GraphNode[] = repos.map((r) => {
    const s = gh.repos[r.name];
    const c = s?.commitsTotal ?? 0;
    const facts = s
      ? [
          plural(c, "commit", "commits"),
          `${fmt(s.mergedPrs)} merged ${s.mergedPrs === 1 ? "PR" : "PRs"}`,
          ...(s.releases.latest ? [`release ${s.releases.latest.tag}`] : []),
          ...(s.ci ? [`CI ${s.ci.conclusion}`] : []),
        ]
      : [];
    return {
      id: `repo:${r.name}`,
      kind: "repo",
      label: r.name,
      line1: r.name,
      line2: s ? plural(c, "commit", "commits") : r.status,
      value: c,
      r: nodeRadius("repo", c, maxCommits),
      kicker: `Repository · ${r.status === "in-progress" ? "in progress" : r.status}`,
      facts,
      detail: r.stack.join(" · "),
      href: "#runs",
      external: false,
      repo: r.name,
    };
  });

  const extNodes: GraphNode[] = extRepos.map((name) => {
    const prs = merged.filter((p) => p.repo === name);
    const [org, short] = name.includes("/") ? name.split("/", 2) : ["", name];
    const one = prs.length === 1 ? prs[0] : null;
    const add = prs.reduce((a, p) => a + p.additions, 0);
    const del = prs.reduce((a, p) => a + p.deletions, 0);
    return {
      id: `ext:${name}`,
      kind: "ext",
      label: name,
      line1: short,
      line2: one ? `${org} · PR #${one.number}` : `${org} · ${prs.length} PRs`,
      value: prs.length,
      r: nodeRadius("ext", prs.length, 0),
      kicker: "Upstream · merged",
      facts: [one ? `PR #${one.number} merged` : `${plural(prs.length, "merged PR", "merged PRs")}`, `+${fmt(add)} −${fmt(del)}`],
      detail: one ? one.title : prs.map((p) => `#${p.number}`).join(" · "),
      href: one ? one.url : `https://github.com/${name}/pulls?q=is%3Apr+is%3Amerged+author%3A${gh.login}`,
      external: true,
    };
  });

  const edges: GraphEdge[] = [
    ...repoNodes.map((n) => ({
      id: `owns:${n.repo}`,
      kind: "owns" as const,
      a: owner.id,
      b: n.id,
      tags: [],
      weight: Math.log1p(gh.repos[n.repo!]?.commitsLastYear ?? 0),
    })),
    ...extNodes.map((n) => ({
      id: `merged:${n.label}`,
      kind: "merged" as const,
      a: owner.id,
      b: n.id,
      tags: [],
      weight: Math.log1p(n.value),
    })),
  ];
  for (let i = 0; i < repos.length; i++)
    for (let j = i + 1; j < repos.length; j++) {
      const [x, y] = [repos[i], repos[j]];
      const keys = new Set(y.stack.map(stackKey));
      const tags = x.stack.filter((t) => keys.has(stackKey(t))).map((t) => t.replace(/\s+v?\d+(\.\d+)*$/, ""));
      if (x.topic === y.topic) tags.push(`topic: ${topicText(x.topic)}`);
      if (tags.length)
        edges.push({ id: `shares:${x.name}~${y.name}`, kind: "shares", a: `repo:${x.name}`, b: `repo:${y.name}`, tags, weight: 0 });
    }

  return { nodes: [owner, ...repoNodes, ...extNodes], edges };
}
