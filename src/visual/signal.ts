// The hero's commit signal: one channel per allowlisted repo, its real daily commit counts over the same 365-day window
// as the Activity heatmap. Pure and browser-safe: the server builds the series (buildSignal), the client only scales,
// smooths and reads it.
import { heatmap } from "../lib/github.ts";
import type { Commit } from "../lib/schema.ts";

export const SIGNAL_TZ = "Asia/Kolkata";

export interface Channel {
  repo: string;
  /** Commits per calendar day, oldest first, aligned with Signal.days. */
  counts: number[];
  total: number;
  peak: number;
}

export interface Signal {
  /** YYYY-MM-DD, oldest first: the heatmap's window. */
  days: string[];
  channels: Channel[];
  /** The busiest single day across every channel: the top of the shared scale. */
  max: number;
}

/** Daily commit counts per repo, in the order given, over the heatmap's window ending on `until` (calendar days in tz). */
export function buildSignal(commits: Commit[], repos: string[], until: Date, tz = SIGNAL_TZ): Signal {
  let days: string[] = [];
  const channels = repos.map((repo) => {
    const daily = heatmap(
      commits.filter((c) => c.repo === repo),
      until,
      tz,
    );
    days = daily.map((d) => d.date);
    const counts = daily.map((d) => d.count);
    return { repo, counts, total: counts.reduce((a, b) => a + b, 0), peak: Math.max(0, ...counts) };
  });
  if (!repos.length) days = heatmap([], until, tz).map((d) => d.date);
  return { days, channels, max: Math.max(0, ...channels.map((c) => c.peak)) };
}

/**
 * The shared, labelled scale: log(1 + n) / log(1 + max). Zero stays zero and the busiest day is 1; one commit still
 * shows (about an eighth of the height next to a 532-commit day), where a linear scale would flatten it to nothing.
 */
export function level(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.log1p(count) / Math.log1p(max);
}

/** Width of each day's bump, in days: wide enough that a busy stretch reads as one flowing ribbon. */
export const SIGMA = 3;
/** Softness of the maximum: high enough that a run of equal days overshoots by under 5%. */
const P = 16;

/**
 * The drawn outline of a channel, sampled `perDay` times per day: a Gaussian bump of width `sigma` days on each day,
 * as tall as that day's level, combined by a soft maximum (p-norm). An isolated day peaks exactly on its date at its
 * exact height, a run of busy days overshoots by a few percent at most, and the kernel stops at 3 sigma, so a quiet
 * stretch is exactly flat: smoothing never draws activity where there was none. The norm is taken relative to each
 * sample's largest bump, so even the smallest level (one commit) never underflows to nothing.
 */
export function envelope(levels: ArrayLike<number>, perDay: number, sigma = SIGMA, p = P): Float32Array {
  const n = levels.length;
  const len = Math.max(0, (n - 1) * perDay + 1);
  const reach = 3 * sigma;
  const bump = (v: number, t: number) => v * Math.exp((-t * t) / (2 * sigma * sigma));
  const each = (fn: (i: number, b: number) => void) => {
    for (let d = 0; d < n; d++) {
      const v = levels[d];
      if (v <= 0) continue;
      const lo = Math.max(0, Math.ceil((d - reach) * perDay));
      const hi = Math.min(len - 1, Math.floor((d + reach) * perDay));
      for (let i = lo; i <= hi; i++) fn(i, bump(v, i / perDay - d));
    }
  };
  const top = new Float64Array(len);
  each((i, b) => (top[i] = Math.max(top[i], b)));
  const sum = new Float64Array(len);
  each((i, b) => (sum[i] += (b / top[i]) ** p));
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) if (top[i] > 0) out[i] = top[i] * sum[i] ** (1 / p);
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "24 Oct 2026" from "2026-10-24": the same format as formatDate in src/lib/time.ts, without Intl. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const commits = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "commit" : "commits"}`;
const clampDay = (sig: Signal, day: number) => Math.min(sig.days.length - 1, Math.max(0, Math.round(day)));

/** The busiest channel on a day; the first in order on a tie (and on a quiet day). */
export function busiestOn(sig: Signal, day: number): number {
  const d = clampDay(sig, day);
  let best = 0;
  sig.channels.forEach((c, i) => {
    if (c.counts[d] > sig.channels[best].counts[d]) best = i;
  });
  return best;
}

export interface Readout {
  date: string;
  repo: string;
  /** The raw count of that calendar day: never a smoothed value. */
  count: number;
  text: string;
}

/** What the hover and focus readout says for a day (snapped to a whole day, clamped to the window). */
export function readoutAt(sig: Signal, day: number, channel = busiestOn(sig, day)): Readout {
  const d = clampDay(sig, day);
  const c = sig.channels[channel];
  const date = dayLabel(sig.days[d]);
  const count = c.counts[d];
  return { date, repo: c.repo, count, text: `${date} · ${c.repo} · ${commits(count)}` };
}

/** The slider's aria-valuetext: the day and every channel's count on it. */
export function valueText(sig: Signal, day: number): string {
  const d = clampDay(sig, day);
  return `${dayLabel(sig.days[d])}: ${sig.channels.map((c) => `${c.repo} ${commits(c.counts[d])}`).join(", ")}`;
}
