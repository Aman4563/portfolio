// Layout for the run graph, run at build time for two fixed boxes (desktop and phone), so the server HTML already
// holds the settled graph and nothing moves when the script arrives. A small force simulation: edge springs, node
// repulsion, a lane pull (own repos above, upstream repos below, everything to the right of the owner) and collision
// between node discs, their labels and the shared-tag labels on edges. Labels pick the side (right, left, below,
// above) that collides least. In the browser, nodes only drift a few units around these rest positions (`drift`).
import { control, qPoint, type Pt } from "./graph-geom.ts";
import type { Graph, GraphNode } from "./graph-model.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Box {
  w: number;
  h: number;
  /** Owner anchor, as fractions of w and h. */
  owner: [number, number];
  /** Lane centres (fractions of w and h) for own repos and upstream repos. */
  lanes: [[number, number], [number, number]];
  /** Spring rest lengths, as fractions of the box width, for owner -> repo / owner -> upstream / repo ~ repo. */
  reach: [number, number, number];
  /** Inner margin kept clear of everything. */
  pad: number;
  /** Least distance between any two discs, labels or edge labels. */
  gap: number;
  /** Drift amplitude in the browser; at most gap / 2, so drifting never closes a gap. */
  drift: number;
  /** Label line sizes (viewBox units): name, stat line. */
  font: [number, number];
  /** Label lines drawn: 2 (name and stat) or 1 (name only; the readout carries the stat). */
  lines: 1 | 2;
  /** Node repulsion, relative. */
  repulse: number;
}

export const BOXES = {
  desktop: {
    w: 640,
    h: 560,
    owner: [0.2, 0.5],
    lanes: [
      [0.64, 0.28],
      [0.62, 0.8],
    ],
    reach: [0.46, 0.48, 0.3],
    pad: 8,
    gap: 12,
    drift: 6,
    font: [13, 10.5],
    lines: 2,
    repulse: 3,
  },
  mobile: {
    w: 350,
    h: 320,
    owner: [0.22, 0.5],
    lanes: [
      [0.62, 0.26],
      [0.6, 0.8],
    ],
    reach: [0.44, 0.46, 0.3],
    pad: 4,
    gap: 6,
    drift: 3,
    font: [11.5, 9.5],
    lines: 1,
    repulse: 0.8,
  },
} satisfies Record<string, Box>;

/** JetBrains Mono advances 0.6 em per character. */
const ADVANCE = 0.6;
const LABEL_GAP = 7; // disc edge to label

export type Side = "r" | "l" | "b" | "t";

export interface Placed {
  id: string;
  x: number;
  y: number;
  r: number;
  side: Side;
  label: Rect;
}

export interface EdgeLabel {
  edge: string;
  text: string;
  /** Text anchor point (centre of the text). */
  x: number;
  y: number;
  rect: Rect;
}

export interface Layout {
  box: Box;
  nodes: Placed[];
  edgeLabels: EdgeLabel[];
  /** Signed bend per edge id (see control() in graph-geom.ts). */
  bends: Record<string, number>;
}

export function rectsOverlap(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

export const labelSize = (n: Pick<GraphNode, "line1" | "line2">, box: Box) =>
  box.lines === 2
    ? { w: Math.max(n.line1.length * ADVANCE * box.font[0], n.line2.length * ADVANCE * box.font[1]), h: box.font[0] * 1.25 + box.font[1] * 1.35 }
    : { w: n.line1.length * ADVANCE * box.font[0], h: box.font[0] * 1.3 };

export function labelRect(x: number, y: number, r: number, side: Side, size: { w: number; h: number }): Rect {
  switch (side) {
    case "r":
      return { x: x + r + LABEL_GAP, y: y - size.h / 2, ...size };
    case "l":
      return { x: x - r - LABEL_GAP - size.w, y: y - size.h / 2, ...size };
    case "b":
      return { x: x - size.w / 2, y: y + r + LABEL_GAP - 2, ...size };
    case "t":
      return { x: x - size.w / 2, y: y - r - LABEL_GAP + 2 - size.h, ...size };
  }
}

export const edgeLabelSize = (text: string, box: Box) => ({ w: text.length * ADVANCE * box.font[1] + 6, h: box.font[1] * 1.5 });

/** A node in the simulation. `tx`/`ty`/`tk`: an optional pull toward a target point. */
export interface Sim {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  fixed: boolean;
  tx?: number;
  ty?: number;
  tk?: number;
  /** Least x this node may take (everything stays right of the owner). */
  minX?: number;
}

export interface Spring {
  a: number;
  b: number;
  rest: number;
  k: number;
}

const REPULSE = 2600; // per 640 x 600 box; scaled with the box's area
const DAMP = 0.6;

/** One step of the force simulation, in place. `alpha` (0..1) scales the forces as the layout cools. */
export function stepLayout(nodes: Sim[], springs: Spring[], box: Box, alpha: number): void {
  const fx = new Float64Array(nodes.length);
  const fy = new Float64Array(nodes.length);
  for (const s of springs) {
    const a = nodes[s.a];
    const b = nodes[s.b];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.max(1e-6, Math.hypot(dx, dy));
    const f = s.k * (d - s.rest) * alpha;
    fx[s.a] += (f * dx) / d;
    fy[s.a] += (f * dy) / d;
    fx[s.b] -= (f * dx) / d;
    fy[s.b] -= (f * dy) / d;
  }
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      let dx = nodes[j].x - nodes[i].x;
      let dy = nodes[j].y - nodes[i].y;
      if (dx === 0 && dy === 0) [dx, dy] = [((i + j) % 2) - 0.5, 0.31];
      const d2 = Math.max(dx * dx + dy * dy, 64);
      const d = Math.sqrt(d2);
      const f = (REPULSE * box.repulse * ((box.w * box.h) / (640 * 600)) * alpha) / d2;
      fx[i] -= (f * dx) / d;
      fy[i] -= (f * dy) / d;
      fx[j] += (f * dx) / d;
      fy[j] += (f * dy) / d;
    }
  nodes.forEach((n, i) => {
    if (n.fixed) return;
    if (n.tk) {
      if (n.tx !== undefined) fx[i] += (n.tx - n.x) * n.tk * alpha;
      if (n.ty !== undefined) fy[i] += (n.ty - n.y) * n.tk * alpha;
    }
    n.vx = (n.vx + fx[i]) * DAMP;
    n.vy = (n.vy + fy[i]) * DAMP;
    n.x += n.vx;
    n.y += n.vy;
    if (n.minX !== undefined && n.x < n.minX) n.x = n.minX;
  });
  // Discs never overlap: push pairs apart to their radii plus the gap (a fixed node does not move).
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) separateDiscs(nodes[i], nodes[j], box.gap);
  for (const n of nodes) if (!n.fixed) clampDisc(n, box);
}

function separateDiscs(a: Sim, b: Sim, gap: number) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let d = Math.hypot(dx, dy);
  const min = a.r + b.r + gap;
  if (d >= min) return;
  if (d < 1e-6) [dx, dy, d] = [0.6, 0.8, 1];
  push(a, b, ((min - d) * dx) / d, ((min - d) * dy) / d);
}

/** Moves a and b apart by (dx, dy) in total, split evenly unless one of them is fixed. */
function push(a: Sim, b: Sim, dx: number, dy: number) {
  if (a.fixed && b.fixed) return;
  const [ka, kb] = a.fixed ? [0, 1] : b.fixed ? [1, 0] : [0.5, 0.5];
  a.x -= dx * ka;
  a.y -= dy * ka;
  b.x += dx * kb;
  b.y += dy * kb;
}

function clampDisc(n: Sim, box: Box) {
  const m = box.pad + n.r + 2;
  n.x = Math.min(box.w - m, Math.max(m, n.x));
  n.y = Math.min(box.h - m, Math.max(m, n.y));
}

/** Shift that brings `r` inside the box's padding, or [0, 0]. */
function intoBox(r: Rect, box: Box): [number, number] {
  const p = box.pad;
  const dx = r.x < p ? p - r.x : r.x + r.w > box.w - p ? box.w - p - (r.x + r.w) : 0;
  const dy = r.y < p ? p - r.y : r.y + r.h > box.h - p ? box.h - p - (r.y + r.h) : 0;
  return [dx, dy];
}

/** Least translation that separates two rects by `gap`: along the axis of smaller overlap, signed from a to b. */
function separation(a: Rect, b: Rect, gap: number): [number, number] {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + gap;
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + gap;
  const sx = a.x + a.w / 2 <= b.x + b.w / 2 ? 1 : -1;
  const sy = a.y + a.h / 2 <= b.y + b.h / 2 ? 1 : -1;
  return ox < oy ? [ox * sx, 0] : [0, oy * sy];
}

const discRect = (n: { x: number; y: number; r: number }, pad = 0): Rect => ({
  x: n.x - n.r - pad,
  y: n.y - n.r - pad,
  w: 2 * (n.r + pad),
  h: 2 * (n.r + pad),
});

/** Does the polyline approximating the edge curve cross the rect? */
function curveHits(a: Pt, c: Pt, b: Pt, r: Rect): boolean {
  for (let i = 1; i < 15; i++) {
    const p = qPoint(a, c, b, i / 15);
    if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return true;
  }
  return false;
}

const BEND = { owns: 0.09, merged: -0.09, shares: 0.32 } as const;

export function layoutGraph(g: Graph, box: Box): Layout {
  const index = new Map(g.nodes.map((n, i) => [n.id, i]));
  const [ox, oy] = [box.w * box.owner[0], box.h * box.owner[1]];
  const repos = g.nodes.filter((n) => n.kind === "repo");
  const exts = g.nodes.filter((n) => n.kind === "ext");

  // Start: own repos fanned above-right of the owner, upstream repos below-right, biggest repos nearest the middle.
  const fan = (k: number, count: number, from: number, to: number) => from + ((to - from) * (k + 0.5)) / Math.max(1, count);
  const sims: Sim[] = g.nodes.map((n) => {
    if (n.kind === "owner") return { x: ox, y: oy, r: n.r, vx: 0, vy: 0, fixed: true };
    const isRepo = n.kind === "repo";
    const k = isRepo ? repos.indexOf(n) : exts.indexOf(n);
    const a = isRepo ? fan(k, repos.length, -1.25, 0.05) : fan(k, exts.length, 0.35, 1.2);
    const reach = box.w * (isRepo ? box.reach[0] : box.reach[1]);
    const lane = isRepo ? box.lanes[0] : box.lanes[1];
    return {
      x: ox + reach * Math.cos(a),
      y: oy + reach * Math.sin(a),
      r: n.r,
      vx: 0,
      vy: 0,
      fixed: false,
      tx: box.w * lane[0],
      ty: box.h * lane[1],
      tk: 0.012,
    };
  });
  const maxR = Math.max(...repos.map((n) => n.r), 1);
  const springs: Spring[] = g.edges.map((e) => {
    // The busiest repos sit nearest the owner.
    const near = e.kind === "owns" ? 1.25 - 0.45 * (g.nodes[index.get(e.b)!].r / maxR) : 1;
    const rest = near * box.w * (e.kind === "owns" ? box.reach[0] : e.kind === "merged" ? box.reach[1] : box.reach[2]);
    return { a: index.get(e.a)!, b: index.get(e.b)!, rest, k: e.kind === "shares" ? 0.012 : 0.03 };
  });
  const sizes = g.nodes.map((n) => labelSize(n, box));
  const sides: Side[] = g.nodes.map((n) => (n.kind === "owner" ? "b" : "r"));
  const bends: Record<string, number> = Object.fromEntries(g.edges.map((e) => [e.id, BEND[e.kind]]));
  const shareEdges = g.edges.filter((e) => e.kind === "shares");
  const edgeText = (e: (typeof g.edges)[number]) => e.tags.join(" · ");

  const labelOf = (i: number, side = sides[i]) => labelRect(sims[i].x, sims[i].y, sims[i].r, side, sizes[i]);
  const curve = (e: (typeof g.edges)[number], bend = bends[e.id]) => {
    const a = sims[index.get(e.a)!];
    const b = sims[index.get(e.b)!];
    return { a, c: control(a, b, bend), b };
  };
  const edgeLabelAt = (e: (typeof g.edges)[number], bend = bends[e.id]): EdgeLabel => {
    const { a, c, b } = curve(e, bend);
    const m = qPoint(a, c, b, 0.5);
    const size = edgeLabelSize(edgeText(e), box);
    return { edge: e.id, text: edgeText(e), x: m.x, y: m.y, rect: { x: m.x - size.w / 2, y: m.y - size.h / 2, ...size } };
  };

  /** How badly a rect sits: overlaps with other discs and labels, edges through it, and leaving the box. */
  const cost = (r: Rect, self: number, skipEdge?: string) => {
    let c = 0;
    sims.forEach((s, j) => {
      if (j !== self && rectsOverlap(r, discRect(s), box.gap)) c += 10;
      if (j !== self && rectsOverlap(r, labelOf(j), box.gap)) c += 10;
    });
    for (const e of g.edges) {
      if (e.id === skipEdge || (self >= 0 && (index.get(e.a) === self || index.get(e.b) === self))) continue;
      const { a, c: k, b } = curve(e);
      if (curveHits(a, k, b, r)) c += 3;
    }
    const [dx, dy] = intoBox(r, box);
    return c + (Math.abs(dx) + Math.abs(dy)) * 0.5;
  };
  const chooseSides = () => {
    g.nodes.forEach((n, i) => {
      const order: Side[] = n.kind === "owner" ? ["b", "t", "l"] : ["r", "l", "b", "t"];
      let best = sides[i];
      let bestCost = Infinity;
      order.forEach((s, rank) => {
        const c = cost(labelOf(i, s), i) + rank * 0.75;
        if (c < bestCost) [best, bestCost] = [s, c];
      });
      sides[i] = best;
    });
    for (const e of shareEdges) {
      const plus = cost(edgeLabelAt(e, Math.abs(BEND.shares)).rect, -1, e.id);
      const minus = cost(edgeLabelAt(e, -Math.abs(BEND.shares)).rect, -1, e.id);
      bends[e.id] = minus < plus ? -Math.abs(BEND.shares) : Math.abs(BEND.shares);
    }
  };

  const lengthen = (i: number, j: number, by: number) => {
    const [a, b] = [sims[i], sims[j]];
    const d = Math.max(1e-6, Math.hypot(b.x - a.x, b.y - a.y));
    push(a, b, ((b.x - a.x) / d) * by, ((b.y - a.y) / d) * by);
  };

  /** Pushes nodes so that labels and edge labels keep clear of everything and stay inside the box. */
  const collide = () => {
    const bodies: { rect: Rect; owners: number[] }[] = [
      ...sims.map((s, i) => ({ rect: discRect(s), owners: [i] })),
      ...sims.map((_, i) => ({ rect: labelOf(i), owners: [i] })),
      ...shareEdges.map((e) => ({ rect: edgeLabelAt(e).rect, owners: [index.get(e.a)!, index.get(e.b)!] })),
    ];
    for (let p = 0; p < bodies.length; p++)
      for (let q = p + 1; q < bodies.length; q++) {
        const [A, B] = [bodies[p], bodies[q]];
        if (!rectsOverlap(A.rect, B.rect, box.gap)) continue;
        if (A.owners.some((o) => B.owners.includes(o))) {
          // An edge label on one of its own ends (disc or label): lengthen the edge.
          const edge = [A, B].find((x) => x.owners.length === 2);
          if (edge) lengthen(edge.owners[0], edge.owners[1], 1.5);
          continue;
        }
        const [dx, dy] = separation(A.rect, B.rect, box.gap);
        // Split the push between the bodies' nodes; an edge label moves both of its ends.
        const movA = A.owners.filter((o) => !sims[o].fixed);
        const movB = B.owners.filter((o) => !sims[o].fixed);
        const share = movA.length && movB.length ? 0.5 : 1;
        for (const o of movA) [sims[o].x, sims[o].y] = [sims[o].x - dx * share * 0.6, sims[o].y - dy * share * 0.6];
        for (const o of movB) [sims[o].x, sims[o].y] = [sims[o].x + dx * share * 0.6, sims[o].y + dy * share * 0.6];
      }
    // Edges keep off labels that are not their own: the label's node steps away from the curve.
    sims.forEach((s, i) => {
      if (s.fixed) return;
      const r = labelOf(i);
      const pad = box.gap / 2;
      const area = { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
      for (const e of g.edges) {
        if (index.get(e.a) === i || index.get(e.b) === i) continue;
        const { a, c, b } = curve(e);
        for (let k = 1; k < 24; k++) {
          const p = qPoint(a, c, b, k / 24);
          if (p.x <= area.x || p.x >= area.x + area.w || p.y <= area.y || p.y >= area.y + area.h) continue;
          const cx = r.x + r.w / 2;
          const cy = r.y + r.h / 2;
          const d = Math.max(1e-6, Math.hypot(cx - p.x, cy - p.y));
          s.x += ((cx - p.x) / d) * 1.2;
          s.y += ((cy - p.y) / d) * 1.2;
          break;
        }
      }
    });
    sims.forEach((s, i) => {
      if (s.fixed) return;
      const [dx, dy] = intoBox(labelOf(i), box);
      s.x += dx;
      s.y += dy;
      if (s.minX !== undefined && s.x < s.minX) s.x = s.minX;
      clampDisc(s, box);
    });
    for (const e of shareEdges) {
      const [dx, dy] = intoBox(edgeLabelAt(e).rect, box);
      for (const o of [index.get(e.a)!, index.get(e.b)!]) if (!sims[o].fixed) [sims[o].x, sims[o].y] = [sims[o].x + dx, sims[o].y + dy];
    }
  };

  const STEPS = 700;
  for (let t = 0; t < STEPS; t++) {
    const alpha = Math.max(0.02, 1 - t / (STEPS * 0.8));
    stepLayout(sims, springs, box, alpha);
    if (t % 25 === 0) chooseSides();
    if (t > STEPS * 0.3) collide();
  }
  chooseSides();
  for (let t = 0; t < 400; t++) collide();

  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    box,
    nodes: g.nodes.map((n, i) => {
      const s = sims[i];
      const [x, y] = [round(s.x), round(s.y)];
      return { id: n.id, x, y, r: n.r, side: sides[i], label: labelRect(x, y, n.r, sides[i], sizes[i]) };
    }),
    edgeLabels: shareEdges.map((e) => edgeLabelAt(e)),
    bends: { ...bends },
  };
}

/**
 * The slow drift around a rest position, as an offset: a point wandering on a slowly turning, slowly breathing circle
 * of at most `amp` units, phased per node so no two move together.
 */
export function drift(i: number, t: number, amp: number): [number, number] {
  const ph = i * 2.399963; // golden angle
  const radius = amp * (0.55 + 0.45 * Math.sin(0.31 * t + ph * 1.7));
  const theta = ph + 0.19 * t + 0.8 * Math.sin(0.11 * t + ph);
  return [radius * Math.cos(theta), radius * Math.sin(theta)];
}
