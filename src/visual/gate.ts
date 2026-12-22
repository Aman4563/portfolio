// When the hero field may animate, and the frame loop that obeys it. Under reduced motion, off screen, in a hidden
// tab or while the list view covers it, the loop requests no frames at all; a redraw (hover, resize, theme) is then
// one coalesced frame. Switching reduced motion on mid-session cancels the queued frame, so the field stops at once.

export interface GateState {
  reduced: boolean;
  inView: boolean;
  hidden: boolean;
  /** The list view is open over the field. */
  paused: boolean;
}

export const shouldAnimate = (s: GateState) => !s.reduced && s.inView && !s.hidden && !s.paused;

export interface Loop {
  set(patch: Partial<GateState>): void;
  /** Draw once soon: the running loop picks it up, otherwise a single frame. */
  invalidate(): void;
  running(): boolean;
  dispose(): void;
}

/**
 * Calls `frame(now)` once per animation frame while `shouldAnimate`, and once on demand otherwise. The first frame is
 * always drawn (a static frame under reduced motion). `raf`/`caf` are injectable for tests.
 */
export function createLoop(
  frame: (now: number) => void,
  initial: GateState,
  raf: (cb: (t: number) => void) => number = (cb) => requestAnimationFrame(cb),
  caf: (h: number) => void = (h) => cancelAnimationFrame(h),
): Loop {
  const state = { ...initial };
  let looping = shouldAnimate(state);
  let handle = 0;
  let pending = false;
  let dead = false;

  const tick = (t: number) => {
    pending = false;
    handle = 0;
    if (dead) return;
    frame(t);
    if (looping) request();
  };
  const request = () => {
    if (pending || dead) return;
    pending = true;
    handle = raf(tick);
  };
  const cancel = () => {
    if (!pending) return;
    caf(handle);
    pending = false;
    handle = 0;
  };

  request(); // the first frame, animated or static
  return {
    set(patch) {
      if (dead) return;
      Object.assign(state, patch);
      const run = shouldAnimate(state);
      if (run === looping) return;
      looping = run;
      if (run) request();
      else cancel();
    },
    invalidate: request,
    running: () => looping && !dead,
    dispose() {
      dead = true;
      cancel();
    },
  };
}
