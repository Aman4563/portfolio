import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadPolicy, loadRepos } from "../../src/lib/content";
import { isCopySafeWith } from "../../src/lib/copy";
import {
  alignToPrincipalAxes,
  firstHeading,
  firstParagraph,
  githubSlug,
  h2Sections,
  humaniseTopic,
  mulberry32,
  project3d,
  project3dWithRanges,
  scaleToUnit,
  stripMarkdown,
} from "../../src/lib/galaxy";
import { GalaxySchema } from "../../src/lib/schema";

// 30 small deterministic test vectors (dimension 8) for the projection only.
const vectors = Array.from({ length: 30 }, (_, i) =>
  Array.from({ length: 8 }, (_, j) => Math.sin((i + 1) * (j + 1) * 0.37) + (i % 3) * 0.5),
);

describe("project3d", () => {
  it("project3d is deterministic for a seed", () => {
    const a = project3d(vectors, 4563);
    const b = project3d(vectors, 4563);
    expect(a).toHaveLength(30);
    expect(a.every((p) => p.length === 3)).toBe(true);
    expect(a).toEqual(b);
  });

  it("reports the pre-scale range of each axis alongside the same points", () => {
    const { points, ranges } = project3dWithRanges(vectors, 4563);
    expect(points).toEqual(project3d(vectors, 4563));
    expect(ranges).toHaveLength(3);
    for (const [lo, hi] of ranges) {
      expect(lo).toBeLessThan(hi);
      expect(Math.round(lo * 1e4) / 1e4).toBe(lo);
      expect(Math.round(hi * 1e4) / 1e4).toBe(hi);
    }
  });

  it("depends on the seed", () => {
    expect(project3d(vectors, 4563)).not.toEqual(project3d(vectors, 1));
  });

  it("scales every axis to span exactly [-1, 1]", () => {
    const p = project3d(vectors, 4563);
    for (const k of [0, 1, 2]) {
      expect(Math.min(...p.map((q) => q[k]))).toBe(-1);
      expect(Math.max(...p.map((q) => q[k]))).toBe(1);
    }
  });
});

describe("galaxy helpers", () => {
  it("mulberry32 repeats for a seed and stays in [0, 1)", () => {
    const a = mulberry32(4563);
    const b = mulberry32(4563);
    const xs = Array.from({ length: 50 }, () => a());
    expect(xs).toEqual(Array.from({ length: 50 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it("scaleToUnit maps each axis to [-1, 1] and rounds to 4 decimals", () => {
    expect(scaleToUnit([[0, 0, 0], [4, 2, 2]])).toEqual([[-1, -1, -1], [1, 1, 1]]);
    expect(scaleToUnit([[1, 1, 1], [1, 1, 1]])).toEqual([[0, 0, 0], [0, 0, 0]]);
    expect(scaleToUnit([[0, 0, 0], [3, 0, 0]])).toEqual([[-1, 0, 0], [1, 0, 0]]);
    expect(scaleToUnit([[0, 0, 0], [3, 3, 0], [1, 0, 0]])[2]).toEqual([-0.3333, -1, 0]);
  });

  // A tilted, elongated cloud: x' = 3t, y' = t + small, z' = small, rotated off the axes.
  const tilted = Array.from({ length: 40 }, (_, i) => {
    const t = i / 39 - 0.5;
    const a = 3 * t + 0.05 * Math.sin(i);
    const b = 0.6 * Math.cos(i * 1.7);
    const c = 0.15 * Math.sin(i * 2.3);
    return [a * 0.8 - b * 0.6, a * 0.6 + b * 0.8, c + 0.3 * a];
  });
  const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  it("alignToPrincipalAxes is a rigid move onto the axes of largest spread", () => {
    const y = alignToPrincipalAxes(tilted);
    for (const [i, j] of [[0, 39], [3, 17], [10, 25]])
      expect(dist(y[i], y[j])).toBeCloseTo(dist(tilted[i], tilted[j]), 9);
    const variance = (k: number) => y.reduce((a, p) => a + p[k] ** 2, 0) / y.length;
    expect(variance(0)).toBeGreaterThan(variance(1));
    expect(variance(1)).toBeGreaterThan(variance(2));
    const cov01 = y.reduce((a, p) => a + p[0] * p[1], 0) / y.length;
    expect(Math.abs(cov01)).toBeLessThan(1e-9);
  });

  it("alignToPrincipalAxes fixes the axis signs, so a rotated input gives the same output", () => {
    const [c, s] = [Math.cos(1.1), Math.sin(1.1)];
    const turned = tilted.map(([x, y, z]) => [x * c - z * s, -y, x * s + z * c]);
    const a = alignToPrincipalAxes(tilted);
    const b = alignToPrincipalAxes(turned);
    a.forEach((p, i) => p.forEach((v, k) => expect(b[i][k]).toBeCloseTo(v, 9)));
  });

  // Inputs below are trimmed copies of real files (finresearch PREREG.md and ARCHITECTURE.md, a Lumen lecture).
  it("firstHeading skips fenced code and strips inline markdown", () => {
    const md = "```bash\n# not a heading\n```\n\n# Vault pre-registration pack (issue #364, roadmap P1.2)\n\nRegistered 22-Oct-2026.";
    expect(firstHeading(md)).toBe("Vault pre-registration pack (issue #364, roadmap P1.2)");
    expect(firstHeading("# Pre-registration: version `book-beta-v1`\n")).toBe("Pre-registration: version book-beta-v1");
    expect(firstHeading("no heading here")).toBeUndefined();
  });

  it("firstParagraph returns the first prose block after the title", () => {
    const md =
      "# Vault pre-registration pack (issue #364, roadmap P1.2)\n\nRegistered 22-Oct-2026, **before any 2008-2021 index-options file**\nhas been downloaded.\n\n## 1. What the vault is\n";
    expect(firstParagraph(md)).toBe("Registered 22-Oct-2026, before any 2008-2021 index-options file has been downloaded.");
  });

  it("h2Sections splits on H2 only and ignores headings inside code", () => {
    const md = [
      "# Architecture",
      "intro",
      "## Principles",
      "- Every claim cites a page.",
      "### Detail",
      "```md",
      "## not a section",
      "```",
      "## Research pipeline (`orchestrator/`, `agents/`)",
      "Body two.",
    ].join("\n");
    const s = h2Sections(md);
    expect(s.map((x) => x.heading)).toEqual(["Principles", "Research pipeline (orchestrator/, agents/)"]);
    expect(s.map((x) => x.slug)).toEqual(["principles", "research-pipeline-orchestrator-agents"]);
    expect(s[0].body).toContain("Every claim cites a page.");
    expect(s[0].body).toContain("## not a section");
    expect(s[1].body).toBe("Body two.");
  });

  it("githubSlug follows GitHub anchors and de-duplicates", () => {
    const seen = new Map<string, number>();
    expect(githubSlug("Installation & Setup", seen)).toBe("installation--setup");
    expect(githubSlug("Markets, signals and accuracy (`adapters/`)", seen)).toBe("markets-signals-and-accuracy-adapters");
    expect(githubSlug("Usage", seen)).toBe("usage");
    expect(githubSlug("Usage", seen)).toBe("usage-1");
    expect(githubSlug("Research pipeline (`orchestrator/`, `mcp_server/`)", seen)).toBe(
      "research-pipeline-orchestrator-mcp_server",
    );
  });

  it("stripMarkdown keeps underscores inside identifiers and drops emphasis", () => {
    expect(stripMarkdown("Research pipeline (`mcp_server/`, `verify/`)")).toBe("Research pipeline (mcp_server/, verify/)");
    expect(stripMarkdown("no `fno_bhav` row was read, **before** any _vault_ file")).toBe(
      "no fno_bhav row was read, before any vault file",
    );
    expect(stripMarkdown("see [the PREREG](evals/PREREG.md) ~~old~~")).toBe("see the PREREG old");
  });

  it("humaniseTopic turns a part folder into a readable topic", () => {
    expect(humaniseTopic("part-01-foundations")).toBe("Foundations");
    expect(humaniseTopic("part-08-nlp-transformers-llms")).toBe("NLP transformers LLMs");
    expect(humaniseTopic("part-11-mlops-production")).toBe("MLOps production");
    expect(humaniseTopic("part-04-data-and-features")).toBe("Data and features");
    expect(humaniseTopic("part-19-fine-tuning-post-training")).toBe("Fine tuning post training");
  });
});

describe("public/galaxy.json", () => {
  const raw = JSON.parse(readFileSync("public/galaxy.json", "utf8"));
  const policy = loadPolicy();
  const allow = new Set(loadRepos().map((r) => `${policy.login}/${r.name}`));

  it("public/galaxy.json validates against GalaxySchema", () => {
    const r = GalaxySchema.safeParse(raw);
    if (!r.success) throw new Error(r.error.message);
  });

  const g = GalaxySchema.parse(raw);
  const { counts, excluded } = g.provenance;

  it("counts every Lumen lecture, sums to the items and has unique ids", () => {
    expect(counts.lumen + excluded.lumen).toBe(143);
    expect(g.items.length).toBe(counts.lumen + counts.finresearch + counts.project);
    for (const s of ["lumen", "finresearch", "project"] as const)
      expect(g.items.filter((i) => i.source === s).length).toBe(counts[s]);
    expect(new Set(g.items.map((i) => i.id)).size).toBe(g.items.length);
    expect(counts.finresearch).toBeGreaterThan(0);
    expect(counts.project).toBeGreaterThan(0);
  });

  it("every p is within [-1, 1]", () => {
    for (const i of g.items) for (const v of i.p) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    for (const k of [0, 1, 2]) expect(Math.max(...g.items.map((i) => Math.abs(i.p[k])))).toBe(1);
  });

  it("records the model, library and UMAP settings", () => {
    expect(g.provenance.model).toBe("Xenova/bge-small-en-v1.5");
    const version = JSON.parse(readFileSync("node_modules/@huggingface/transformers/package.json", "utf8")).version;
    expect(g.provenance.library).toBe(`@huggingface/transformers@${version}`);
    expect(g.provenance.umap).toEqual({ nNeighbors: 15, minDist: 0.1, nComponents: 3, seed: 4563 });
    expect(g.provenance.layout.method).toBe("UMAP output rotated onto its principal axes, each axis scaled to [-1, 1]");
    expect(g.provenance.layout.preScaleRanges).toHaveLength(3);
    for (const [lo, hi] of g.provenance.layout.preScaleRanges) expect(lo).toBeLessThan(hi);
  });

  it("reads only allowlisted repos and links to blobs at their pinned SHAs", () => {
    for (const s of g.provenance.sources) expect(allow.has(s.repo)).toBe(true);
    const prefixes = g.provenance.sources.map((s) => `https://github.com/${s.repo}/blob/${s.sha}/`);
    for (const i of g.items) expect(prefixes.some((p) => i.url.startsWith(p))).toBe(true);
  });

  it("passes the copy rule in every title, topic and url", () => {
    for (const i of g.items) {
      expect(isCopySafeWith(i.title, policy.bannedWords), i.title).toBe(true);
      expect(isCopySafeWith(i.topic, policy.bannedWords), i.topic).toBe(true);
      expect(isCopySafeWith(i.url, policy.bannedWords), i.url).toBe(true);
    }
  });

  it("is compact: coordinates carry at most 4 decimals", () => {
    for (const i of g.items) for (const v of i.p) expect(Math.round(v * 1e4) / 1e4).toBe(v);
  });
});
