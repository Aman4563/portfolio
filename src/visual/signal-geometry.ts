// Geometry of the commit signal, shared by the server-rendered static frame (SVG) and the canvas that animates it.
// Vertical positions are in viewBox units (0..VB_H); the box is stretched to the field, so both layers line up.

export const VB_H = 1000;
/** viewBox units per day along x: integer coordinates for every sample at 2 samples per day. */
export const UNITS_PER_DAY = 10;

export interface Lanes {
  /** Each channel's baseline, back (top) to front (bottom). */
  base: number[];
  /** Half-height of a band at level 1. */
  amp: number;
}

/**
 * One baseline per channel, stacked like oscilloscope channels, close enough that the busiest bands overlap their
 * neighbours (the layered look) and far enough that every quiet baseline reads as its own line.
 */
export function lanes(n: number): Lanes {
  const amp = 290;
  const gap = 76;
  const mid = 500;
  const base = Array.from({ length: n }, (_, i) => Math.round(mid + (i - (n - 1) / 2) * gap));
  return { base, amp };
}

/**
 * The closed outline of a channel's band (base ± amp * env) for the static frame: one subpath per run of activity,
 * starting and ending on the baseline. Quiet stretches are not drawn here (the baseline is its own line).
 */
export function bandPath(env: Float32Array, perDay: number, base: number, amp: number, unitsPerDay = UNITS_PER_DAY): string {
  const x = (i: number) => Math.round((i / perDay) * unitsPerDay);
  const up = (i: number) => Math.round(base - amp * env[i]);
  const down = (i: number) => Math.round(base + amp * env[i]);
  let d = "";
  let i = 0;
  while (i < env.length) {
    if (env[i] <= 0) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < env.length && env[j + 1] > 0) j++;
    const a = Math.max(0, i - 1);
    const b = Math.min(env.length - 1, j + 1);
    d += `M${x(a)} ${base}`;
    for (let k = a + 1; k <= b; k++) d += `L${x(k)} ${up(k)}`;
    for (let k = b - 1; k > a; k--) d += `L${x(k)} ${down(k)}`;
    d += "Z";
    i = j + 1;
  }
  return d;
}

/**
 * Strand k of K inside a band, twisted by theta: its offset from the baseline as a share of the band's half-height
 * (-1..1), and its depth (1 in front, 0 behind) for shading. K strands at even phases fill the band edge to edge at any
 * twist, so the band's outline is always the data, while the twist moves inside it.
 */
export function strand(k: number, K: number, theta: number): { off: number; depth: number } {
  const a = theta + (k / K) * Math.PI * 2;
  return { off: Math.sin(a), depth: (Math.cos(a) + 1) / 2 };
}

/** x of a (fractional) day in a window of n days drawn from x0 (first day) to x1 (today). */
export const xOfDay = (day: number, x0: number, x1: number, n: number) => x0 + (day / (n - 1)) * (x1 - x0);

/** The whole day under x, clamped to the window. */
export function dayAtX(x: number, x0: number, x1: number, n: number): number {
  return Math.min(n - 1, Math.max(0, Math.round(((x - x0) / (x1 - x0)) * (n - 1))));
}

/**
 * The channel under a pointer at height y (viewBox units), given each channel's envelope at the pointer's day: of the
 * bands that hold y (a quiet channel counts as a thin band around its baseline), the one whose baseline is nearest;
 * outside every band, the nearest baseline.
 */
export function pickChannel(y: number, env: number[], l: Lanes, minHalf = 24): number {
  const holds = (i: number) => Math.abs(y - l.base[i]) <= Math.max(minHalf, l.amp * env[i]);
  const all = l.base.map((_, i) => i);
  const pool = all.some(holds) ? all.filter(holds) : all;
  return pool.reduce((best, i) => (Math.abs(y - l.base[i]) < Math.abs(y - l.base[best]) ? i : best), pool[0]);
}
