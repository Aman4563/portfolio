// The two figures of "How I test AI systems" that hold numbers. The build draws the first state, the browser the rest.
import { rng, type Arm } from "./experiment.ts";

/** 100 simulated tasks, from easy to very hard: the first try that solves each one, or 99 for none in ten. */
export const FIRST_SOLVE: readonly number[] = (() => {
  const r = rng(11);
  return Array.from({ length: 100 }, (_, i) => {
    const p = 0.62 * Math.pow(1 - i / 104, 2.1) + 0.012;
    for (let k = 1; k <= 10; k++) if (r() < p) return k;
    return 99;
  });
})();
export const solvedWithin = (k: number): number => FIRST_SOLVE.filter((f) => f <= k).length;
export const solvedText = (k: number): string => `tasks solved at least once in ${k === 1 ? "one try" : `${k} tries`}. This is Pass@${k}.`;

const BLUE = "#1F4FE0";
const ORANGE = "#E4572E";
const INK = "#0E1628";
const SOFT = "#4C576C";

export interface ChartOptions {
  width: number;
  /** Hidden tests on. */
  sealed: boolean;
  /** How much of the training to draw, 0 to 1. */
  upTo?: number;
  /** Also draw each of the 20 agents. */
  runs?: boolean;
}
export const CHART_HEIGHT = 270;

/** The inside of the reward chart's <svg>. */
export function rewardChart(d: Arm, { width, sealed, upTo = 1, runs = true }: ChartOptions): string {
  const small = width < 520;
  const left = 46;
  const right = width - (small ? 10 : 134);
  const bottom = CHART_HEIGHT - 30;
  const n = d.score.length;
  const shown = Math.max(2, Math.round(upTo * n));
  const x = (i: number) => left + ((right - left) * i) / (n - 1);
  const y = (v: number) => bottom - ((bottom - 14) * v) / 100;
  const path = (a: number[]) => "M" + a.slice(0, shown).map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("L");
  const text = (tx: number, ty: number, s: string, extra: string) => `<text x="${tx}" y="${ty}" font-family="Hanken Grotesk" ${extra}>${s}</text>`;
  const quiet = `font-size="14" fill="${SOFT}"`;

  let o = "";
  for (const v of [0, 50, 100]) o += `<path d="M${left} ${y(v)}H${right}" stroke="#D3DAE7"/>${text(left - 8, y(v) + 5, `${v}%`, `text-anchor="end" ${quiet}`)}`;
  if (runs) for (const r of d.runs) o += `<path d="${path(r.work)}" fill="none" stroke="${ORANGE}" stroke-opacity=".2"/>`;
  o += `<path d="${path(d.score)}" fill="none" stroke="${BLUE}" stroke-width="3"/>`;
  o += `<path d="${path(d.work)}" fill="none" stroke="${ORANGE}" stroke-width="3" ${sealed ? 'stroke-dasharray="9 9"' : ""}/>`;

  const score = d.score[shown - 1];
  const work = d.work[shown - 1];
  const end = x(shown - 1);
  for (const [v, c] of [[score, BLUE], [work, ORANGE]] as const) o += `<circle cx="${end}" cy="${y(v)}" r="6" fill="${c}" stroke="#F1F4FB" stroke-width="2"/>`;
  if (upTo === 1) {
    const label = (ty: number, s: string) =>
      small ? text(end, ty, s, `text-anchor="end" font-weight="700" font-size="15" fill="${INK}"`) : text(end + 14, ty, s, `font-weight="700" font-size="16" fill="${INK}"`);
    const s = `${Math.round(score)}% score`;
    const w = `${Math.round(work)}% work done`;
    if (sealed) o += small ? label(y(score) + 26, `${s} and work`) : label(y(score) + 6, s) + label(y(score) + 27, w);
    else o += label(y(score) + (small ? 24 : 6), s) + label(y(work) + (small ? -38 : 6), w);
  }
  return o + text(left, CHART_HEIGHT - 6, "Start of training", quiet) + text(right, CHART_HEIGHT - 6, "1,000 rounds", `text-anchor="end" ${quiet}`);
}
