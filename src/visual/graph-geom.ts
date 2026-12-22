// Geometry for the run graph: the gently bent edges (quadratic Béziers), points along them, and hit testing.

export interface Pt {
  x: number;
  y: number;
}

/** Control point of an edge from a to b, bent to the left of a->b by `bend` times the chord's length. */
export function control(a: Pt, b: Pt, bend: number): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return { x: (a.x + b.x) / 2 + dy * bend, y: (a.y + b.y) / 2 - dx * bend };
}

/** The point at t in [0, 1] on the quadratic Bézier a, c, b. */
export function qPoint(a: Pt, c: Pt, b: Pt, t: number): Pt {
  if (t <= 0) return { x: a.x, y: a.y };
  if (t >= 1) return { x: b.x, y: b.y };
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** Arc length of the quadratic Bézier, by summing 32 chords (well under a pixel off for these short edges). */
export function qLength(a: Pt, c: Pt, b: Pt): number {
  let len = 0;
  let prev = a;
  for (let i = 1; i <= 32; i++) {
    const p = qPoint(a, c, b, i / 32);
    len += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return len;
}

const MIN_HIT = 12; // a small node is still a 24 px target for a mouse
const MIN_HIT_TOUCH = 22; // and a 44 px one for a finger
const SLOP = 4;

/**
 * Index of the node under (x, y), or -1. A node is hit within max(radius, minimum) + slop of its centre; where two
 * hit areas overlap, the node whose edge is nearer wins, so a small node beside a big one stays reachable.
 */
export function pick(nodes: readonly { x: number; y: number; r: number }[], x: number, y: number, opts: { touch?: boolean } = {}): number {
  const min = opts.touch ? MIN_HIT_TOUCH : MIN_HIT;
  let best = -1;
  let bestScore = Infinity;
  nodes.forEach((n, i) => {
    const d = Math.hypot(n.x - x, n.y - y);
    if (d > Math.max(n.r, min) + SLOP) return;
    const score = d - n.r;
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

/**
 * Client coordinates to viewBox units for an SVG drawn with preserveAspectRatio "xMidYMid meet" inside `rect`.
 * `scale` is viewBox units per CSS pixel.
 */
export function toViewBox(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  vb: { w: number; h: number },
) {
  const s = Math.min(rect.width / vb.w, rect.height / vb.h);
  const ox = (rect.width - vb.w * s) / 2;
  const oy = (rect.height - vb.h * s) / 2;
  return { x: (clientX - rect.left - ox) / s, y: (clientY - rect.top - oy) / s, scale: 1 / s };
}
