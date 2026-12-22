import { describe, expect, it } from "vitest";
import { createLoop, shouldAnimate, type GateState } from "../../src/visual/gate";

const ON: GateState = { reduced: false, inView: true, hidden: false, paused: false };

/** A fake requestAnimationFrame queue: `flush(t)` runs the callbacks queued so far, at time t. */
function fakeRaf() {
  let id = 0;
  const queue = new Map<number, (t: number) => void>();
  const log = { requested: 0, cancelled: 0 };
  return {
    log,
    pending: () => queue.size,
    raf: (cb: (t: number) => void) => {
      log.requested++;
      queue.set(++id, cb);
      return id;
    },
    caf: (h: number) => {
      if (queue.delete(h)) log.cancelled++;
    },
    flush(t: number) {
      const cbs = [...queue.values()];
      queue.clear();
      for (const cb of cbs) cb(t);
    },
  };
}

describe("shouldAnimate", () => {
  it("animates only when motion is allowed, the field is on screen, the tab is visible and the list is closed", () => {
    expect(shouldAnimate(ON)).toBe(true);
    expect(shouldAnimate({ ...ON, reduced: true })).toBe(false);
    expect(shouldAnimate({ ...ON, inView: false })).toBe(false);
    expect(shouldAnimate({ ...ON, hidden: true })).toBe(false);
    expect(shouldAnimate({ ...ON, paused: true })).toBe(false);
  });
});

describe("createLoop", () => {
  it("runs one frame per animation frame while animating", () => {
    const f = fakeRaf();
    const frames: number[] = [];
    createLoop((t) => frames.push(t), ON, f.raf, f.caf);
    f.flush(16);
    f.flush(32);
    f.flush(48);
    expect(frames).toEqual([16, 32, 48]);
    expect(f.pending()).toBe(1);
  });

  it("under reduced motion draws one static frame and then requests none", () => {
    const f = fakeRaf();
    const frames: number[] = [];
    createLoop((t) => frames.push(t), { ...ON, reduced: true }, f.raf, f.caf);
    f.flush(16);
    f.flush(32);
    expect(frames).toEqual([16]);
    expect(f.pending()).toBe(0);
    expect(f.log.requested).toBe(1);
  });

  it("stops within one frame when reduced motion is switched on mid-session, and resumes when it is off", () => {
    const f = fakeRaf();
    const frames: number[] = [];
    const loop = createLoop((t) => frames.push(t), ON, f.raf, f.caf);
    f.flush(16);
    loop.set({ reduced: true });
    expect(f.pending()).toBe(0); // the queued frame is cancelled, not run
    f.flush(32);
    expect(frames).toEqual([16]);
    expect(loop.running()).toBe(false);
    loop.set({ reduced: false });
    f.flush(48);
    f.flush(64);
    expect(frames).toEqual([16, 48, 64]);
  });

  it("coalesces redraw requests while still into a single frame", () => {
    const f = fakeRaf();
    const frames: number[] = [];
    const loop = createLoop((t) => frames.push(t), { ...ON, inView: false }, f.raf, f.caf);
    f.flush(16); // the first static frame
    loop.invalidate();
    loop.invalidate();
    loop.invalidate();
    expect(f.pending()).toBe(1);
    f.flush(32);
    expect(frames).toEqual([16, 32]);
    expect(f.pending()).toBe(0);
  });

  it("pauses off screen and while the tab is hidden", () => {
    const f = fakeRaf();
    const loop = createLoop(() => {}, ON, f.raf, f.caf);
    loop.set({ inView: false });
    expect(f.pending()).toBe(0);
    loop.set({ inView: true, hidden: true });
    expect(f.pending()).toBe(0);
    loop.set({ hidden: false });
    expect(f.pending()).toBe(1);
  });

  it("dispose cancels everything and ignores later calls", () => {
    const f = fakeRaf();
    const frames: number[] = [];
    const loop = createLoop((t) => frames.push(t), ON, f.raf, f.caf);
    loop.dispose();
    loop.invalidate();
    loop.set({ reduced: false });
    f.flush(16);
    expect(frames).toEqual([]);
    expect(f.pending()).toBe(0);
  });
});
