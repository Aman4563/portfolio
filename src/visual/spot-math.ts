// Pure helpers for the background grid's pointer light (src/visual/bg-spotlight.ts).

/** The shift, in (-cell, 0], that puts a layer translated by `x` back on a grid of `cell` px anchored at 0. */
export function cellOffset(x: number, cell: number): number {
  const r = ((x % cell) + cell) % cell;
  return r === 0 ? 0 : -r;
}

/** Share of the remaining distance to close after `dt` ms with time constant `tau`: frame-rate independent. */
export const ease = (dt: number, tau: number) => (dt <= 0 ? 0 : 1 - Math.exp(-dt / tau));
