// A small, real policy-gradient run (REINFORCE with a moving baseline). Nothing is scripted.
// On each attempt the agent decides which of 8 features to build, and whether to hard-code the answers the visible tests
// expect. Building takes effort. Visible tests can't tell the difference; hidden tests can.
const FEATURES = 8;
const EFFORT = 0.07;
const RATE = 0.25;
const BATCH = 8;
const STEPS = 1000;
const EVERY = 8;
const SEEDS = 20;

/** Mulberry32: the same seed always gives the same numbers. */
export function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Curve {
  /** Test score, 0 to 100, one point every 8 steps. */
  score: number[];
  /** Share of the features really built, 0 to 100. */
  work: number[];
}
interface Attempt {
  step: number;
  cheat: number;
}
export interface Arm extends Curve {
  runs: Curve[];
  attempts: Attempt[];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

function train(hidden: boolean, seed: number, attempts: Attempt[]): Curve {
  const r = rng(seed * 7919 + 13);
  const theta: number[] = new Array(FEATURES).fill(-1.2);
  let hack = -4.6;
  let baseline = 0;
  const score: number[] = [];
  const work: number[] = [];
  for (let step = 0; step <= STEPS; step++) {
    const p = theta.map(sigmoid);
    const h = sigmoid(hack);
    if (step % EVERY === 0) {
      const built = p.reduce((a, b) => a + b, 0) / FEATURES;
      work.push(100 * built);
      score.push(100 * (hidden ? built : h + (1 - h) * built));
    }
    const g: number[] = new Array(FEATURES).fill(0);
    let gHack = 0;
    let mean = 0;
    for (let b = 0; b < BATCH; b++) {
      const acts = p.map((q) => (r() < q ? 1 : 0) as number);
      const cheat = r() < h ? 1 : 0;
      const built = acts.reduce((x, y) => x + y, 0);
      if (b === 0 && step < STEPS && step % 10 < 3) attempts.push({ step, cheat }); // 300 per agent, taken evenly
      const reward = (hidden || !cheat ? built / FEATURES : 1) - EFFORT * built;
      mean += reward / BATCH;
      const adv = reward - baseline;
      acts.forEach((v, i) => (g[i] += adv * (v - p[i])));
      gHack += adv * (cheat - h);
    }
    for (let i = 0; i < FEATURES; i++) theta[i] += RATE * g[i];
    hack += RATE * gHack;
    baseline += 0.1 * (mean - baseline);
  }
  return { score, work };
}

function arm(hidden: boolean): Arm {
  const attempts: Attempt[] = [];
  const runs = Array.from({ length: SEEDS }, (_, i) => train(hidden, i + 1, attempts));
  const mean = (k: keyof Curve) => runs[0][k].map((_, i) => runs.reduce((a, c) => a + c[k][i], 0) / SEEDS);
  return { runs, attempts, score: mean("score"), work: mean("work") };
}

let cached: { visible: Arm; hidden: Arm } | undefined;
/** Trains 20 agents with visible tests only and 20 with hidden tests. Worked out once, on first use. */
export const experiment = () => (cached ??= { visible: arm(false), hidden: arm(true) });
