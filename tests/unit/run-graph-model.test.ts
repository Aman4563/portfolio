import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildGraph, nodeRadius, stackKey } from "../../src/visual/graph-model";
import type { GithubSnapshot, Policy, RepoEntry } from "../../src/lib/schema";

const repos = (JSON.parse(readFileSync("content/repos.json", "utf8")) as { repos: RepoEntry[] }).repos;
const gh = JSON.parse(readFileSync("data/github.json", "utf8")) as GithubSnapshot;
const policy = JSON.parse(readFileSync("content/policy.json", "utf8")) as Policy;

const repo = (name: string, stack: string[], topic = name): RepoEntry => ({
  name,
  title: name,
  summary: "",
  status: "shipped",
  topic,
  stack,
});
const stats = (commitsTotal: number, commitsLastYear = commitsTotal, mergedPrs = 0) => ({
  commitsTotal,
  commitsLastYear,
  mergedPrs,
  stars: 0,
  pushedAt: "2026-12-01T00:00:00Z",
  releases: { count: 0 },
  languages: {},
});
const pr = (repo: string, number: number, title = "Fix a thing") => ({
  repo,
  number,
  title,
  url: `https://github.com/${repo}/pull/${number}`,
  mergedAt: "2026-12-20T10:00:00Z",
  additions: 10,
  deletions: 2,
});
const snap = (over: Partial<GithubSnapshot>): GithubSnapshot => ({
  fetchedAt: "2026-12-22T00:00:00Z",
  login: "Aman4563",
  repos: {},
  commits: [],
  externalPrs: [],
  openExternalPrs: [],
  skillEvidence: [],
  ...over,
});

describe("stackKey", () => {
  it("drops a trailing version and case, nothing else", () => {
    expect(stackKey("React 19")).toBe("react");
    expect(stackKey("React")).toBe("react");
    expect(stackKey("Python 3.12")).toBe("python");
    expect(stackKey("Next.js")).toBe("next.js");
    expect(stackKey("Vite PWA")).toBe("vite pwa");
    expect(stackKey("three.js")).toBe("three.js");
    expect(stackKey("v2")).toBe("v2"); // a tag that is only a version stays itself
  });
});

describe("buildGraph on the real content", () => {
  const g = buildGraph(repos, gh, policy);
  const ids = g.nodes.map((n) => n.id);

  it("has one owner, one node per allowlisted repo and one per external repo with a merged PR", () => {
    const external = [...new Set(gh.externalPrs.map((p) => p.repo))];
    expect(g.nodes.filter((n) => n.kind === "owner")).toHaveLength(1);
    expect(g.nodes.filter((n) => n.kind === "repo").map((n) => n.label)).toEqual(repos.map((r) => r.name));
    expect(g.nodes.filter((n) => n.kind === "ext").map((n) => n.label)).toEqual(external);
    expect(g.nodes).toHaveLength(1 + repos.length + external.length);
  });

  it("links the owner to every repo and every external repo, and repos only where they share a stack tag or topic", () => {
    expect(g.edges.filter((e) => e.kind === "owns")).toHaveLength(repos.length);
    expect(g.edges.filter((e) => e.kind === "merged")).toHaveLength(3);
    const shares = g.edges.filter((e) => e.kind === "shares").map((e) => `${e.a}~${e.b}:${e.tags.join("+")}`);
    expect(shares.sort()).toEqual(
      ["repo:finresearch~repo:chatbot:FastAPI", "repo:lumen-ai-notes~repo:chatbot:React", "repo:chatbot~repo:portfolio:TypeScript"].sort(),
    );
    for (const e of g.edges) {
      expect(ids).toContain(e.a);
      expect(ids).toContain(e.b);
    }
  });

  it("every shared tag is really in both repos' stacks", () => {
    const stackOf = new Map(repos.map((r) => [`repo:${r.name}`, r.stack.map(stackKey)]));
    for (const e of g.edges.filter((x) => x.kind === "shares"))
      for (const t of e.tags) {
        expect(stackOf.get(e.a)).toContain(stackKey(t));
        expect(stackOf.get(e.b)).toContain(stackKey(t));
      }
  });

  it("repo readouts carry the same numbers as the run tiles", () => {
    for (const r of repos) {
      const n = g.nodes.find((x) => x.id === `repo:${r.name}`)!;
      const s = gh.repos[r.name];
      expect(n.value).toBe(s.commitsTotal);
      expect(n.facts).toContain(`${s.commitsTotal.toLocaleString("en-US")} ${s.commitsTotal === 1 ? "commit" : "commits"}`);
      expect(n.facts).toContain(`${s.mergedPrs.toLocaleString("en-US")} merged ${s.mergedPrs === 1 ? "PR" : "PRs"}`);
      expect(n.href).toBe("#runs");
      expect(n.repo).toBe(r.name);
    }
  });

  it("the owner's readout uses the stats strip's totals", () => {
    const owner = g.nodes.find((n) => n.kind === "owner")!;
    const commits = Object.values(gh.repos).reduce((a, r) => a + r.commitsLastYear, 0);
    const prs = Object.values(gh.repos).reduce((a, r) => a + r.mergedPrs, 0) + gh.externalPrs.length;
    expect(owner.label).toBe(gh.login);
    expect(owner.facts).toContain(`${commits.toLocaleString("en-US")} commits in the last 12 months`);
    expect(owner.facts).toContain(`${prs.toLocaleString("en-US")} merged pull requests`);
    expect(owner.href).toBe(`https://github.com/${gh.login}`);
  });

  it("external nodes open the merged PR and show its real diff size", () => {
    for (const p of gh.externalPrs) {
      const n = g.nodes.find((x) => x.id === `ext:${p.repo}`)!;
      expect(n.href).toBe(p.url);
      expect(n.facts).toContain(`PR #${p.number} merged`);
      expect(n.facts).toContain(`+${p.additions} −${p.deletions}`);
    }
  });

  it("pulse weights follow commits in the last 12 months, so a repo with none gets no pulses", () => {
    const w = (name: string) => g.edges.find((e) => e.kind === "owns" && e.b === `repo:${name}`)!.weight;
    expect(w("chatbot")).toBe(0); // 0 commits in the last 12 months
    expect(w("finresearch")).toBeGreaterThan(w("lumen-ai-notes"));
    expect(w("lumen-ai-notes")).toBeGreaterThan(w("portfolio"));
    expect(w("portfolio")).toBeGreaterThan(0);
  });

  it("node size follows real commit counts, biggest first, with a floor", () => {
    const r = (name: string) => g.nodes.find((n) => n.id === `repo:${name}`)!.r;
    expect(r("finresearch")).toBeGreaterThan(r("lumen-ai-notes"));
    expect(r("lumen-ai-notes")).toBeGreaterThan(r("chatbot"));
    expect(r("chatbot")).toBeGreaterThanOrEqual(r("portfolio"));
    expect(r("portfolio")).toBeGreaterThanOrEqual(4);
  });
});

describe("buildGraph edge cases", () => {
  it("drops external PRs that fail the copy policy, and groups several PRs to one repo into one node", () => {
    const g = buildGraph(
      [repo("a", ["Python"])],
      snap({
        repos: { a: stats(5) },
        externalPrs: [pr("x/one", 1), pr("x/one", 2), pr("y/two", 3, "Add Claude support")],
      }),
      policy,
    );
    expect(g.nodes.filter((n) => n.kind === "ext").map((n) => n.label)).toEqual(["x/one"]);
    const one = g.nodes.find((n) => n.id === "ext:x/one")!;
    expect(one.value).toBe(2);
    expect(one.facts).toContain("2 merged PRs");
    expect(one.href).toBe("https://github.com/x/one/pulls?q=is%3Apr+is%3Amerged+author%3AAman4563");
  });

  it("links repos on a shared topic as well as a shared tag, once per pair", () => {
    const g = buildGraph(
      [repo("a", ["Go", "Redis"], "infra"), repo("b", ["Go 1.22", "Redis"], "infra"), repo("c", ["Rust"], "cli")],
      snap({ repos: { a: stats(1), b: stats(1), c: stats(1) } }),
      policy,
    );
    const shares = g.edges.filter((e) => e.kind === "shares");
    expect(shares).toHaveLength(1);
    expect(shares[0].tags).toEqual(["Go", "Redis", "topic: infra"]);
  });

  it("a repo with no GitHub stats still gets a node with size at the floor and no pulses", () => {
    const g = buildGraph([repo("a", ["Python"])], snap({}), policy);
    const n = g.nodes.find((x) => x.id === "repo:a")!;
    expect(n.r).toBe(nodeRadius("repo", 0, 0));
    expect(g.edges.find((e) => e.b === "repo:a")!.weight).toBe(0);
  });

  it("an empty allowlist gives just the owner", () => {
    const g = buildGraph([], snap({}), policy);
    expect(g.nodes.map((n) => n.kind)).toEqual(["owner"]);
    expect(g.edges).toEqual([]);
  });
});
