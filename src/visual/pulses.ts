// Light pulses on the neighbour graph: each pulse walks a few hops along the links, node to node, then rests and
// starts a new walk somewhere else. Pure state stepping with a seeded generator, so a run can be replayed in tests.
import type { Graph } from "./graph.ts";

export interface PulseOptions {
  /** Pulses alive at once. */
  count: number;
  /** Travel speed in layout units per second (the cloud spans about 2 units). */
  speed: number;
  /** Bounds on one hop's duration, in ms. */
  minDur: number;
  maxDur: number;
  /** Hops in one walk before the pulse rests and respawns elsewhere. */
  maxHops: number;
  /** Rest between walks, in ms (scaled by a random factor in [0.5, 1.5)). */
  rest: number;
}

/** One pulse: travelling along `edge` from node `from` to node `to`, starting at `t0` (ms) for `dur` ms. */
export interface Pulse {
  edge: number;
  from: number;
  to: number;
  t0: number;
  dur: number;
  hop: number;
}

/** mulberry32: small seeded generator in [0, 1). Its own copy, so client code never imports src/lib/galaxy.ts. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(xs: T[], rng: () => number) => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))];

const durationOf = (g: Graph, edge: number, o: PulseOptions) =>
  Math.min(o.maxDur, Math.max(o.minDur, (g.len[edge] / o.speed) * 1000));

/** Sets `p` on `edge`, leaving node `from`. */
function travel(p: Pulse, g: Graph, edge: number, from: number, t0: number, o: PulseOptions) {
  const [a, b] = g.edges[edge];
  p.edge = edge;
  p.from = from;
  p.to = from === a ? b : a;
  p.t0 = t0;
  p.dur = durationOf(g, edge, o);
}

/** A new walk from a random node, after a randomised rest. */
function spawn(p: Pulse, g: Graph, t: number, rng: () => number, o: PulseOptions) {
  let node = Math.floor(rng() * g.n);
  for (let tries = 0; g.adj[node].length === 0 && tries < g.n; tries++) node = (node + 1) % g.n;
  p.hop = 0;
  travel(p, g, pick(g.adj[node], rng), node, t + o.rest * (0.5 + rng()), o);
}

/** `count` pulses, their first hops staggered over the first couple of seconds after `now`. */
export function createPulses(g: Graph, now: number, rng: () => number, o: PulseOptions): Pulse[] {
  return Array.from({ length: o.count }, (_, i) => {
    const p: Pulse = { edge: 0, from: 0, to: 0, t0: 0, dur: 0, hop: 0 };
    spawn(p, g, now + (i / o.count) * 2000 * rng(), rng, o);
    return p;
  });
}

/** Where a pulse is along its hop: 0 at `from` (and while resting before it starts), 1 at `to`. */
export const progress = (p: Pulse, now: number) => Math.min(1, Math.max(0, (now - p.t0) / p.dur));

/**
 * Advances every pulse to `now`: a pulse that reached its node hops on along another link from it (never straight
 * back unless it is a dead end), or, after `maxHops`, rests and starts a new walk. Returns the nodes reached.
 * After a long gap (a hidden tab) the walk restarts from `now` instead of replaying what was missed.
 */
export function stepPulses(ps: Pulse[], g: Graph, now: number, rng: () => number, o: PulseOptions): number[] {
  const arrived: number[] = [];
  for (const p of ps) {
    for (let guard = 0; p.t0 + p.dur <= now && guard < 8; guard++) {
      const end = p.t0 + p.dur;
      const stale = now - end > o.maxDur; // too far behind: do not replay
      if (!stale) arrived.push(p.to);
      const start = stale ? now : end;
      if (p.hop + 1 >= o.maxHops) {
        spawn(p, g, start, rng, o);
        continue;
      }
      const options = g.adj[p.to].filter((e) => e !== p.edge);
      p.hop += 1;
      travel(p, g, options.length ? pick(options, rng) : p.edge, p.to, start, o);
    }
    if (p.t0 + p.dur <= now) spawn(p, g, now, rng, o); // still behind after the guard: start afresh
  }
  return arrived;
}
