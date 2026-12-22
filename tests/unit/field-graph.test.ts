import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adjacency, edgesOf, knn } from "../../src/visual/graph";

const items = JSON.parse(readFileSync("public/galaxy.json", "utf8")).items as { p: number[] }[];
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("knn", () => {
  const line = [
    [0, 0, 0],
    [1, 0, 0],
    [3, 0, 0],
    [6, 0, 0],
  ];

  it("lists each point's k nearest others, nearest first, never itself", () => {
    expect(knn(line, 2)).toEqual([
      [1, 2],
      [0, 2],
      [1, 0], // 0 and 3 are both 3 away: the lower index wins
      [2, 1],
    ]);
  });

  it("caps k at the number of other points", () => {
    expect(knn(line.slice(0, 2), 3)).toEqual([[1], [0]]);
    expect(knn([[0, 0, 0]], 3)).toEqual([[]]);
  });

  it("matches a brute-force search on the real 183 points (k = 3)", () => {
    const pts = items.map((i) => i.p);
    const nn = knn(pts, 3);
    expect(nn).toHaveLength(pts.length);
    nn.forEach((row, i) => {
      expect(row).toHaveLength(3);
      expect(new Set(row).size).toBe(3);
      expect(row).not.toContain(i);
      const others = pts.map((p, j) => ({ j, d: dist(pts[i], p) })).filter((o) => o.j !== i);
      others.sort((a, b) => a.d - b.d || a.j - b.j);
      expect(row).toEqual(others.slice(0, 3).map((o) => o.j));
    });
  });
});

describe("edgesOf", () => {
  it("turns a neighbour table into sorted, unique, undirected edges", () => {
    expect(
      edgesOf([
        [1, 2],
        [0, 2],
        [1, 0],
        [2, 1],
      ]),
    ).toEqual([
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 3],
    ]);
  });

  it("keeps every point linked on the real data, with at most k edges per point from its own row", () => {
    const nn = knn(
      items.map((i) => i.p),
      3,
    );
    const edges = edgesOf(nn);
    const deg = new Array(items.length).fill(0);
    for (const [a, b] of edges) {
      expect(a).toBeLessThan(b);
      deg[a]++;
      deg[b]++;
    }
    expect(Math.min(...deg)).toBeGreaterThanOrEqual(3);
    expect(edges.length).toBeLessThanOrEqual(items.length * 3);
    expect(edges.length).toBeGreaterThanOrEqual((items.length * 3) / 2);
  });
});

describe("adjacency", () => {
  it("lists, per node, the indices of the edges that touch it", () => {
    const edges: [number, number][] = [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
    ];
    expect(adjacency(4, edges)).toEqual([[0, 1], [0, 2, 3], [1, 2], [3]]);
  });
});
