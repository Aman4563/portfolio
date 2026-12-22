import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildGraph } from "../../src/visual/graph-model";
import { BOXES, drift, layoutGraph, rectsOverlap, stepLayout, type Rect } from "../../src/visual/graph-layout";
import type { GithubSnapshot, Policy, RepoEntry } from "../../src/lib/schema";

const repos = (JSON.parse(readFileSync("content/repos.json", "utf8")) as { repos: RepoEntry[] }).repos;
const gh = JSON.parse(readFileSync("data/github.json", "utf8")) as GithubSnapshot;
const policy = JSON.parse(readFileSync("content/policy.json", "utf8")) as Policy;
const graph = buildGraph(repos, gh, policy);

const disc = (x: number, y: number, r: number): Rect => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });
const inside = (r: Rect, w: number, h: number) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;

describe("rectsOverlap", () => {
  it("is true for overlapping boxes and false for boxes a gap apart", () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 12, y: 0, w: 10, h: 10 })).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 12, y: 0, w: 10, h: 10 }, 3)).toBe(true);
  });
});

for (const [name, box] of Object.entries(BOXES)) {
  describe(`layoutGraph in the ${name} box (${box.w}x${box.h})`, () => {
    const out = layoutGraph(graph, box);

    it("places every node once, deterministically", () => {
      expect(out.nodes.map((p) => p.id)).toEqual(graph.nodes.map((n) => n.id));
      expect(layoutGraph(graph, box)).toEqual(out);
    });

    it("keeps every node and label inside the box", () => {
      for (const p of out.nodes) {
        expect(inside(disc(p.x, p.y, p.r + 2), box.w, box.h), `${p.id} disc`).toBe(true);
        expect(inside(p.label, box.w, box.h), `${p.id} label`).toBe(true);
      }
      for (const l of out.edgeLabels) expect(inside(l.rect, box.w, box.h), `${l.text} edge label`).toBe(true);
    });

    it("no two nodes, labels or edge labels come closer than the box's gap", () => {
      const rects: [string, Rect][] = [
        ...out.nodes.map((p) => [`${p.id} disc`, disc(p.x, p.y, p.r + 3)] as [string, Rect]),
        ...out.nodes.map((p) => [`${p.id} label`, p.label] as [string, Rect]),
        ...out.edgeLabels.map((l) => [`${l.text} edge label`, l.rect] as [string, Rect]),
      ];
      const hits: string[] = [];
      for (let i = 0; i < rects.length; i++)
        for (let j = i + 1; j < rects.length; j++) {
          const [a, ra] = rects[i];
          const [b, rb] = rects[j];
          const own = a.split(" ")[0] === b.split(" ")[0]; // a node's own label sits beside its own disc
          if (!own && rectsOverlap(ra, rb, box.gap)) hits.push(`${a} × ${b}`);
        }
      expect(hits).toEqual([]);
    });

    it("a node's label sits beside its disc without covering it", () => {
      for (const p of out.nodes) expect(rectsOverlap(p.label, disc(p.x, p.y, p.r)), p.id).toBe(false);
    });

    it("pins the owner at its anchor and keeps its own repos and the external ones in separate lanes", () => {
      const owner = out.nodes.find((p) => p.id === "owner")!;
      expect(owner.x).toBeCloseTo(box.w * box.owner[0], 5);
      expect(owner.y).toBeCloseTo(box.h * box.owner[1], 5);
      const mean = (kind: string) => {
        const ys = out.nodes.filter((p) => p.id.startsWith(`${kind}:`)).map((p) => p.y);
        return ys.reduce((a, b) => a + b, 0) / ys.length;
      };
      expect(mean("repo")).toBeLessThan(mean("ext"));
    });

    it("labels one edge label per shared-tag edge", () => {
      expect(out.edgeLabels.map((l) => l.text).sort()).toEqual(
        graph.edges.filter((e) => e.kind === "shares").map((e) => e.tags.join(" · ")).sort(),
      );
    });
  });
}

describe("stepLayout", () => {
  it("pushes two overlapping nodes apart", () => {
    const box = BOXES.desktop;
    const a = { x: 300, y: 300, r: 10, vx: 0, vy: 0, fixed: false };
    const b = { x: 302, y: 300, r: 10, vx: 0, vy: 0, fixed: false };
    const before = Math.hypot(b.x - a.x, b.y - a.y);
    for (let i = 0; i < 30; i++) stepLayout([a, b], [], box, 1);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(before + 20);
  });

  it("never moves a fixed node", () => {
    const box = BOXES.desktop;
    const a = { x: 100, y: 100, r: 10, vx: 0, vy: 0, fixed: true };
    const b = { x: 101, y: 100, r: 10, vx: 0, vy: 0, fixed: false };
    for (let i = 0; i < 30; i++) stepLayout([a, b], [], box, 1);
    expect([a.x, a.y]).toEqual([100, 100]);
  });

  it("an edge spring pulls a far node toward its rest length", () => {
    const box = BOXES.desktop;
    const a = { x: 100, y: 300, r: 10, vx: 0, vy: 0, fixed: true };
    const b = { x: 560, y: 300, r: 10, vx: 0, vy: 0, fixed: false };
    for (let i = 0; i < 200; i++) stepLayout([a, b], [{ a: 0, b: 1, rest: 180, k: 0.05 }], box, 1);
    expect(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 180)).toBeLessThan(25);
  });
});

describe("drift", () => {
  it("stays within its amplitude, is deterministic and differs per node", () => {
    for (let i = 0; i < 8; i++)
      for (let t = 0; t < 120; t += 0.37) {
        const [dx, dy] = drift(i, t, 6);
        expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(6 + 1e-9);
      }
    expect(drift(3, 10, 6)).toEqual(drift(3, 10, 6));
    expect(drift(3, 10, 6)).not.toEqual(drift(4, 10, 6));
  });

  it("is slow: one frame moves a node by a tiny fraction of a pixel", () => {
    for (let i = 0; i < 8; i++)
      for (let t = 0; t < 60; t += 1.1) {
        const [ax, ay] = drift(i, t, 6);
        const [bx, by] = drift(i, t + 1 / 60, 6);
        expect(Math.hypot(bx - ax, by - ay)).toBeLessThan(0.1);
      }
  });

  it("stays small next to the gaps the layout leaves, so drifting never makes things touch", () => {
    for (const box of Object.values(BOXES)) expect(box.drift * 2).toBeLessThanOrEqual(box.gap);
  });
});
