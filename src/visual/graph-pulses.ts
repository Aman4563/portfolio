// Pulse scheduling for the run graph. Light pulses leave the owner along its edges at random, seeded times (a Poisson
// process at `rate` per second); each pulse picks its edge in proportion to the edge's weight, which comes from real
// activity (src/visual/graph-model.ts). An edge with no activity never pulses.

export interface Pulse {
  edge: number;
  /** Seconds on the scheduler's clock. */
  start: number;
  duration: number;
  /** Runs from the edge's second end to its first (a relay leaving the node it arrived at). */
  reverse?: boolean;
}

export interface SchedulerOptions {
  /** Mean pulses per second over all edges. */
  rate: number;
  seed: number;
  /** Minimum seconds between two pulses on the same edge, so they never overlap into one blob. */
  minGap: number;
  /** Most pulses in flight at once. */
  maxActive: number;
  duration: (edge: number) => number;
}

/** Small, fast, seeded PRNG (mulberry32): the same sequence on every load. */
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

export function createScheduler(weights: readonly number[], opts: SchedulerOptions) {
  const rand = mulberry32(opts.seed);
  const total = weights.reduce((a, w) => a + Math.max(0, w), 0);
  const lastOnEdge = weights.map(() => -Infinity);
  const flying: number[] = []; // end times of pulses in flight
  let next = 0; // time of the next arrival
  let primed = false;
  const gapAfter = () => -Math.log(1 - rand()) / opts.rate;
  const pickEdge = () => {
    let x = rand() * total;
    for (let i = 0; i < weights.length; i++) {
      const w = Math.max(0, weights[i]);
      if (w === 0) continue;
      if (x < w) return i;
      x -= w;
    }
    return weights.findLastIndex((w) => w > 0);
  };

  return {
    /** Pulses that start after the previous call, up to and including `now`, in time order. */
    until(now: number): Pulse[] {
      const out: Pulse[] = [];
      if (total <= 0 || opts.rate <= 0) return out;
      if (!primed) {
        primed = true;
        next = now + gapAfter();
      }
      // Back from a long pause: skip ahead instead of releasing every missed pulse at once.
      if (now - next > 0.25) next = now - 0.25;
      while (next <= now) {
        const t = next;
        next += gapAfter();
        for (let i = flying.length - 1; i >= 0; i--) if (flying[i] <= t) flying.splice(i, 1);
        if (flying.length >= opts.maxActive) continue;
        const edge = pickEdge();
        if (t - lastOnEdge[edge] < opts.minGap) continue;
        const duration = opts.duration(edge);
        lastOnEdge[edge] = t;
        flying.push(t + duration);
        out.push({ edge, start: t, duration });
      }
      return out;
    },
  };
}
