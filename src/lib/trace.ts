// The faint "signal trace" drawn behind each section: a learning curve that climbs and settles, with a small damped
// ripple. Deterministic per seed (the section index), so the server renders the same curve on every build.
export const TRACE_BOX = { w: 600, h: 120 } as const;

const r1 = (v: number) => Math.round(v * 10) / 10;

export function tracePath(seed: number): string {
  const { w, h } = TRACE_BOX;
  const n = 24;
  const rate = 120 + 30 * (seed % 4); // how fast it climbs
  const phase = seed * 1.7;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w;
    const rise = 1 - Math.exp(-x / rate);
    const ripple = Math.sin(x / 26 + phase) * 7 * Math.exp(-x / 320) + Math.sin(x / 9 + phase * 2) * 1.8;
    const y = h - 14 - rise * (h - 40) + ripple;
    pts.push([x, Math.min(h - 2, Math.max(2, y))]);
  }
  // Catmull-Rom through the points, written as cubic Béziers.
  let d = `M${pts[0][0]} ${r1(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(n, i + 2)]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    const clampY = (v: number) => Math.min(h, Math.max(0, v));
    d += ` C${r1(c1[0])} ${r1(clampY(c1[1]))} ${r1(c2[0])} ${r1(clampY(c2[1]))} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d;
}
