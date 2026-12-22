// Timing of the commit signal's motion. All pure functions of elapsed milliseconds, so a slow frame never drifts.

/** The first draw: the strands are written on from the first day to today. */
export const INTRO_MS = 2400;
/** The playhead crosses the year in SWEEP_MS, rests on today for REST_MS, then starts again. */
export const SWEEP_MS = 7200;
export const REST_MS = 3600;
/** Today's point pulses once every PULSE_MS. */
export const PULSE_MS = 2400;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const smooth = (p: number) => p * p * (3 - 2 * p);

/** Write-on progress, 0 at the start, 1 from INTRO_MS on. */
export function intro(t: number): number {
  return easeOut(clamp01(t / INTRO_MS));
}

const FADE_IN = 600;
const FADE_OUT = 1200;

/** Playhead position (0 = first day, 1 = today) and opacity, t ms after the intro. */
export function playhead(t: number): { pos: number; alpha: number } {
  const c = ((t % (SWEEP_MS + REST_MS)) + SWEEP_MS + REST_MS) % (SWEEP_MS + REST_MS);
  if (c < SWEEP_MS) {
    const p = c / SWEEP_MS;
    // Mostly constant speed, like a scope's sweep, eased at both ends.
    return { pos: 0.6 * p + 0.4 * smooth(p), alpha: smooth(clamp01(c / FADE_IN)) };
  }
  const r = SWEEP_MS + REST_MS - c;
  return { pos: 1, alpha: smooth(clamp01(r / FADE_OUT)) };
}

/** Today's pulse ring: its radius (0..1 of the largest) and opacity, repeating every PULSE_MS. */
export function pulse(t: number): { r: number; alpha: number } {
  const c = (((t % PULSE_MS) + PULSE_MS) % PULSE_MS) / PULSE_MS;
  return { r: easeOut(c), alpha: (1 - c) ** 2 };
}

/** A frame slower than this (under 24 a second) counts as slow; 30 fps does not. */
export const SLOW_FRAME_MS = 42;
/** The quality decision looks back over the last second of frames, and at least this many of them. */
export const SLOW_SPAN_MS = 1000;
export const SLOW_MIN_FRAMES = 4;

/**
 * Adaptive quality: true when more than half of the frames in the last second (at least SLOW_MIN_FRAMES of them) were
 * slow, which is what a software rasterizer or a weak phone looks like. A long frame or two (a GC pause, a busy main
 * thread) is not enough, and nothing is decided before a full second of frames.
 */
export function slowRaster(intervals: readonly number[]): boolean {
  let span = 0;
  let slow = 0;
  for (let i = intervals.length - 1, count = 1; i >= 0; i--, count++) {
    span += intervals[i];
    if (intervals[i] > SLOW_FRAME_MS) slow++;
    if (span >= SLOW_SPAN_MS && count >= SLOW_MIN_FRAMES) return slow * 2 > count;
  }
  return false;
}
