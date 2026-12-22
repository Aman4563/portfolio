// Pure timing and geometry for the motion layer: no DOM, so each is unit-tested (tests/unit/motion-schedule.test.ts).

export interface Entering {
  /** The container the item belongs to: each container's stagger counts from zero. */
  group: unknown;
  top: number;
  left: number;
}

/** Items whose tops differ by less than this many px are on the same row. */
const ROW = 6;

/**
 * Delays for items that entered view together: per container, in reading order (row by row, then left to right), one
 * `step` apart, with the wait capped at `maxSteps` steps so the end of a long list is never held back. Returned in the
 * order given.
 */
export function staggerDelays(items: Entering[], step: number, maxSteps: number): number[] {
  const groups = new Map<unknown, number[]>();
  items.forEach((it, i) => {
    const g = groups.get(it.group);
    if (g) g.push(i);
    else groups.set(it.group, [i]);
  });
  const out = new Array<number>(items.length).fill(0);
  for (const idx of groups.values()) {
    idx.sort((a, b) => {
      const dy = items[a].top - items[b].top;
      return Math.abs(dy) < ROW ? items[a].left - items[b].left : dy;
    });
    idx.forEach((i, rank) => (out[i] = Math.min(rank, maxSteps) * step));
  }
  return out;
}

/** Delays that sweep across columns left to right (by x), spread evenly over `span` ms; cells in a column share one. */
export function columnDelays(xs: number[], span: number): number[] {
  const cols = [...new Set(xs)].sort((a, b) => a - b);
  const at = new Map(cols.map((x, k) => [x, cols.length > 1 ? (k / (cols.length - 1)) * span : 0]));
  return xs.map((x) => at.get(x)!);
}

/** The inverse of easeOutCubic (1 - (1 - t)^3): the time at which it reaches `y`. */
const easeOutInv = (y: number) => 1 - Math.cbrt(1 - Math.min(1, Math.max(0, y)));

/**
 * Start and length of each segment's grow, so the bar fills as one sweep, eased out over `total` ms: each segment
 * starts as the previous one ends and runs linearly, which traces the whole bar's curve piece by piece.
 */
export function fillSchedule(shares: number[], total: number): { delay: number; duration: number }[] {
  const sum = shares.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return shares.map((s) => {
    const from = easeOutInv(acc / sum);
    acc += s;
    const to = easeOutInv(acc / sum);
    return { delay: from * total, duration: (to - from) * total };
  });
}

/** How much of a list (top `top`, `height` tall, in viewport px) a line drawn down to `anchor` px covers: 0 to 1. */
export function drawProgress(top: number, height: number, anchor: number): number {
  if (height <= 0) return 1;
  return Math.min(1, Math.max(0, (anchor - top) / height));
}

/** How many dots (their offsets down the list, ascending) a line drawn `drawn` px long has reached. */
export function litCount(dots: number[], drawn: number): number {
  let n = 0;
  while (n < dots.length && dots[n] <= drawn) n++;
  return n;
}

/**
 * rotateX and rotateY (degrees) that turn the part of a `w` x `h` tile under the pointer (x, y, from its top left)
 * toward the viewer, at most `max` degrees in all.
 */
export function tiltAngles(x: number, y: number, w: number, h: number, max: number): [number, number] {
  let nx = w > 0 ? (x - w / 2) / (w / 2) : 0;
  let ny = h > 0 ? (y - h / 2) / (h / 2) : 0;
  const len = Math.hypot(nx, ny);
  if (len > 1) [nx, ny] = [nx / len, ny / len];
  // CSS rotateX(+) takes the top edge away and rotateY(+) the right edge away, so both turn the other way. (+ 0 turns
  // a -0 into 0.)
  return [ny * max + 0, -nx * max + 0];
}
