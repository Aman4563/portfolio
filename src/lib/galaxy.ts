// Build-time helpers for the embedding galaxy: the seeded 3D projection and the Markdown readers.
// Used by scripts/build-galaxy.ts and the unit tests. The island imports types only, so umap-js never ships.
import { UMAP } from "umap-js";

export type Vec3 = [number, number, number];

export const UMAP_PARAMS = { nNeighbors: 15, minDist: 0.1, nComponents: 3 } as const;

/** mulberry32: a small seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round4 = (v: number) => {
  const r = Math.round(v * 1e4) / 1e4;
  return r === 0 ? 0 : r; // no -0 in the JSON
};

/** Maps each axis independently onto [-1, 1] (min to -1, max to 1). Rounds to 4 decimals. */
export function scaleToUnit(points: number[][]): Vec3[] {
  const lo = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k])));
  return points.map(
    (p) => [0, 1, 2].map((k) => round4(hi[k] > lo[k] ? ((p[k] - lo[k]) / (hi[k] - lo[k])) * 2 - 1 : 0)) as Vec3,
  );
}

/** Eigenvectors of a symmetric 3x3 matrix (cyclic Jacobi), ordered by decreasing eigenvalue. */
function eigenvectors3(m: number[][]): number[][] {
  const a = m.map((r) => r.slice());
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const pairs = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  for (let sweep = 0; sweep < 50; sweep++) {
    if (Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]) < 1e-15) break;
    for (const [p, q] of pairs) {
      if (a[p][q] === 0) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const [kp, kq] = [a[k][p], a[k][q]];
        a[k][p] = c * kp - s * kq;
        a[k][q] = s * kp + c * kq;
      }
      for (let k = 0; k < 3; k++) {
        const [pk, qk] = [a[p][k], a[q][k]];
        a[p][k] = c * pk - s * qk;
        a[q][k] = s * pk + c * qk;
      }
      for (let k = 0; k < 3; k++) {
        const [kp, kq] = [v[k][p], v[k][q]];
        v[k][p] = c * kp - s * kq;
        v[k][q] = s * kp + c * kq;
      }
    }
  }
  return [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]).map((i) => [v[0][i], v[1][i], v[2][i]]);
}

/**
 * Centres the cloud and turns it onto its principal axes (largest spread on x): an orthogonal move that keeps every
 * distance. Each axis's sign is fixed by the skew of the points along it, so the result does not depend on how UMAP
 * happened to orient the cloud.
 */
export function alignToPrincipalAxes(points: number[][]): number[][] {
  const n = points.length;
  const mean = [0, 1, 2].map((k) => points.reduce((a, p) => a + p[k], 0) / n);
  const x = points.map((p) => p.map((v, k) => v - mean[k]));
  const cov = [0, 1, 2].map((i) => [0, 1, 2].map((j) => x.reduce((a, p) => a + p[i] * p[j], 0) / n));
  const axes = eigenvectors3(cov);
  const y = x.map((p) => axes.map((ax) => ax[0] * p[0] + ax[1] * p[1] + ax[2] * p[2]));
  for (let k = 0; k < 3; k++) {
    let skew = y.reduce((a, p) => a + p[k] ** 3, 0);
    if (Math.abs(skew) < 1e-12) skew = y.reduce((a, p) => (Math.abs(p[k]) > Math.abs(a) ? p[k] : a), 0);
    if (skew < 0) for (const p of y) p[k] = -p[k];
  }
  return y;
}

/** How project3d turns UMAP's output into coordinates; recorded in galaxy.json's provenance. */
export const LAYOUT = "UMAP output rotated onto its principal axes, each axis scaled to [-1, 1]";

/**
 * UMAP to 3D with a mulberry32 PRNG seeded by `seed`, then laid out as LAYOUT says. Same input and seed, same output.
 * Why per-axis scaling: UMAP's distances between separate clusters carry no meaning, and with one global scale the
 * gap between the curriculum and the finance experiments took the whole frame. Aligning first puts that gap on x, so
 * y and z show the structure inside the clusters. `ranges` are each aligned axis's [min, max] before scaling, so the
 * stretch per axis is on record.
 */
export function project3dWithRanges(vectors: number[][], seed: number): { points: Vec3[]; ranges: [number, number][] } {
  const umap = new UMAP({ ...UMAP_PARAMS, random: mulberry32(seed) });
  const aligned = alignToPrincipalAxes(umap.fit(vectors));
  const ranges = [0, 1, 2].map(
    (k) => [round4(Math.min(...aligned.map((p) => p[k]))), round4(Math.max(...aligned.map((p) => p[k])))] as [number, number],
  );
  return { points: scaleToUnit(aligned), ranges };
}

export function project3d(vectors: number[][], seed: number): Vec3[] {
  return project3dWithRanges(vectors, seed).points;
}

/** Removes inline Markdown (links, emphasis, code ticks, HTML) and collapses whitespace. Intra-word `_` stays. */
export function stripMarkdown(s: string): string {
  const code: string[] = []; // code spans are kept verbatim, so `__init__` stays intact
  return s
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, (_, c: string) => `\u0000${code.push(c) - 1}\u0000`)
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])([*_])(?!\s)(.+?)\2(?![\w*])/g, "$1$3")
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => code[Number(i)])
    .replace(/\s+/g, " ")
    .trim();
}

/** Lines with fenced code blocks blanked out, so headings inside code are never read as headings. */
function proseLines(md: string): { line: string; code: boolean }[] {
  let fence: string | null = null;
  return md.split(/\r?\n/).map((line) => {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (m) {
      if (fence === null) fence = m[1][0];
      else if (m[1][0] === fence) fence = null;
      return { line, code: true };
    }
    return { line, code: fence !== null };
  });
}

/** Text of the first `# ` heading outside code, inline Markdown removed. */
export function firstHeading(md: string): string | undefined {
  for (const { line, code } of proseLines(md)) {
    const m = !code && line.match(/^#\s+(.+?)\s*#*\s*$/);
    if (m) return stripMarkdown(m[1]);
  }
  return undefined;
}

/** First prose paragraph after the first heading (not a heading, list, table, quote or code). */
export function firstParagraph(md: string): string {
  const lines = proseLines(md);
  const start = lines.findIndex((l) => !l.code && /^#\s/.test(l.line));
  const para: string[] = [];
  for (const { line, code } of lines.slice(start + 1)) {
    const blank = line.trim() === "";
    if (para.length > 0 && (blank || code || /^\s*#/.test(line))) break;
    if (code || blank || /^\s*([#>|]|[-*+]\s|\d+\.\s)/.test(line)) continue;
    para.push(line.trim());
  }
  return stripMarkdown(para.join(" "));
}

/** GitHub's heading anchor (github-slugger rules); `seen` de-duplicates within one document. */
export function githubSlug(heading: string, seen: Map<string, number>): string {
  const base = stripMarkdown(heading)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replace(/ /g, "-");
  const n = seen.get(base) ?? 0;
  seen.set(base, n + 1);
  return n === 0 ? base : `${base}-${n}`;
}

export interface Section {
  heading: string;
  slug: string;
  body: string;
}

/** Every `## ` section outside code, with its body up to the next H2 (H3+ stay inside the body). */
export function h2Sections(md: string): Section[] {
  const seen = new Map<string, number>();
  const out: { heading: string; slug: string; lines: string[] }[] = [];
  for (const { line, code } of proseLines(md)) {
    const h = !code && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) {
      const slug = githubSlug(h[2], seen); // GitHub counts every heading level for duplicates
      if (h[1].length === 2) {
        out.push({ heading: stripMarkdown(h[2]), slug, lines: [] });
        continue;
      }
      if (h[1].length === 1) {
        out.push({ heading: "", slug: "", lines: [] }); // an H1 ends the current section
        continue;
      }
    }
    out.at(-1)?.lines.push(line);
  }
  return out
    .filter((s) => s.heading !== "")
    .map((s) => ({ heading: s.heading, slug: s.slug, body: s.lines.join("\n").trim() }));
}

const ACRONYMS: Record<string, string> = { nlp: "NLP", llms: "LLMs", llm: "LLM", mlops: "MLOps", ml: "ML", ai: "AI" };

/** "part-08-nlp-transformers-llms" → "NLP transformers LLMs". */
export function humaniseTopic(folder: string): string {
  const words = folder.replace(/^part-\d+-/, "").split("-").filter(Boolean);
  const text = words.map((w) => ACRONYMS[w] ?? w).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
