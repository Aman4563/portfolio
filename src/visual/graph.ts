// The neighbour graph the hero field draws: each point linked to its k nearest others in the embedding's 3D layout.
// Computed at build time (src/components/Galaxy.astro) from the real coordinates in public/galaxy.json.

export type Edge = [number, number];

/** The field's graph: point count, undirected edges (a < b), the edges at each node, and each edge's 3D length. */
export interface Graph {
  n: number;
  edges: Edge[];
  adj: number[][];
  len: number[];
}

/** Each point's k nearest other points by Euclidean distance, nearest first; equal distances go to the lower index. */
export function knn(points: ArrayLike<number>[], k: number): number[][] {
  return Array.from(points, (p, i) => {
    const near: { j: number; d: number }[] = [];
    for (let j = 0; j < points.length; j++) {
      if (j === i) continue;
      const q = points[j];
      near.push({ j, d: (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 });
    }
    near.sort((a, b) => a.d - b.d || a.j - b.j);
    return near.slice(0, k).map((o) => o.j);
  });
}

/** Undirected, de-duplicated edges from a neighbour table, as [low, high] pairs in sorted order. */
export function edgesOf(nn: number[][]): Edge[] {
  const seen = new Set<number>();
  const out: Edge[] = [];
  const n = nn.length;
  nn.forEach((row, i) =>
    row.forEach((j) => {
      const [a, b] = i < j ? [i, j] : [j, i];
      const key = a * n + b;
      if (seen.has(key)) return;
      seen.add(key);
      out.push([a, b]);
    }),
  );
  return out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

/** For each of `n` nodes, the indices of the edges that touch it. */
export function adjacency(n: number, edges: Edge[]): number[][] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  edges.forEach(([a, b], e) => {
    adj[a].push(e);
    adj[b].push(e);
  });
  return adj;
}
