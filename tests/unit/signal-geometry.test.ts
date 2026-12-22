import { describe, expect, it } from "vitest";
import {
  bandPath,
  dayAtX,
  lanes,
  pickChannel,
  strand,
  VB_H,
  xOfDay,
  type Lanes,
} from "../../src/visual/signal-geometry.ts";
import { INTRO_MS, intro, playhead, pulse, PULSE_MS, REST_MS, slowRaster, SLOW_FRAME_MS, SLOW_MIN_FRAMES, SLOW_SPAN_MS, SWEEP_MS } from "../../src/visual/signal-time.ts";

const nums = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

describe("lanes", () => {
  it("gives each channel its own baseline, back to front, inside the box with room for the tallest band", () => {
    for (const n of [1, 4, 6]) {
      const l = lanes(n);
      expect(l.base).toHaveLength(n);
      for (let i = 1; i < n; i++) expect(l.base[i]).toBeGreaterThan(l.base[i - 1]);
      for (const b of l.base) {
        expect(b - l.amp).toBeGreaterThanOrEqual(0);
        expect(b + l.amp).toBeLessThanOrEqual(VB_H);
      }
    }
  });
});

describe("bandPath (the static frame)", () => {
  it("draws nothing for a channel that never moved", () => {
    expect(bandPath(new Float32Array(10), 1, 500, 200)).toBe("");
  });

  it("closes one band per run of activity, touching the baseline at both ends", () => {
    const env = new Float32Array([0, 0, 0.5, 1, 0.5, 0, 0, 0.2, 0, 0]);
    const d = bandPath(env, 1, 500, 200, 10);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/Z/g)).toHaveLength(2);
    const v = nums(d);
    // Every y lies within base ± amp * peak.
    for (let i = 1; i < v.length; i += 2) {
      expect(v[i]).toBeGreaterThanOrEqual(300);
      expect(v[i]).toBeLessThanOrEqual(700);
    }
    // The first run starts on the baseline at day 1 (the last quiet sample) and peaks at day 3, 200 units out.
    expect(v.slice(0, 2)).toEqual([10, 500]);
    expect(v).toContain(300);
    expect(v).toContain(700);
  });

  it("uses integer viewBox units", () => {
    const env = new Float32Array([0, 0.333, 0.777, 0.1, 0]);
    expect(bandPath(env, 2, 500, 200, 10)).not.toMatch(/\./);
  });
});

describe("strand", () => {
  it("spreads K strands across the whole band at any twist, front and back", () => {
    for (const theta of [0, 0.4, 1.3, 2.9]) {
      const offs = Array.from({ length: 12 }, (_, k) => strand(k, 12, theta));
      expect(Math.max(...offs.map((o) => o.off))).toBeGreaterThan(0.95);
      expect(Math.min(...offs.map((o) => o.off))).toBeLessThan(-0.95);
      for (const o of offs) {
        expect(Math.abs(o.off)).toBeLessThanOrEqual(1);
        expect(o.depth).toBeGreaterThanOrEqual(0);
        expect(o.depth).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("day and x", () => {
  it("map the window onto [x0, x1] and back, snapping to whole days", () => {
    expect(xOfDay(0, 100, 1100, 365)).toBe(100);
    expect(xOfDay(364, 100, 1100, 365)).toBe(1100);
    expect(dayAtX(100, 100, 1100, 365)).toBe(0);
    expect(dayAtX(1100, 100, 1100, 365)).toBe(364);
    expect(dayAtX(xOfDay(200, 100, 1100, 365) + 1, 100, 1100, 365)).toBe(200);
    expect(dayAtX(-50, 100, 1100, 365)).toBe(0);
    expect(dayAtX(5000, 100, 1100, 365)).toBe(364);
  });
});

describe("pickChannel", () => {
  const l: Lanes = { base: [300, 400, 500, 600], amp: 250 };

  it("picks the channel whose band holds the pointer; where bands overlap, the one whose baseline is nearest", () => {
    // Channel 1 is wide here (0.8 * 250 = 200 either side), the others flat.
    expect(pickChannel(250, [0, 0.8, 0, 0], l)).toBe(1);
    expect(pickChannel(590, [0, 0.8, 0, 0], l)).toBe(3); // on channel 3's baseline, inside channel 1's band
    // The crest of a tall band 0 that rises above an overlapping band 1: the pointer is on band 0.
    expect(pickChannel(220, [1, 0.8, 0, 0], l)).toBe(0);
  });

  it("falls back to the nearest baseline outside every band", () => {
    expect(pickChannel(20, [0, 0, 0, 0], l)).toBe(0);
    expect(pickChannel(980, [0, 0, 0, 0], l)).toBe(3);
    expect(pickChannel(455, [0, 0, 0, 0], l)).toBe(2);
  });
});

describe("timing", () => {
  it("the intro writes the signal on from 0 to 1 and stays drawn", () => {
    expect(intro(0)).toBe(0);
    expect(intro(INTRO_MS)).toBe(1);
    expect(intro(INTRO_MS * 3)).toBe(1);
    let prev = -1;
    for (let t = 0; t <= INTRO_MS; t += 50) {
      expect(intro(t)).toBeGreaterThanOrEqual(prev);
      prev = intro(t);
    }
  });

  it("the playhead sweeps the year to today, rests there, then repeats", () => {
    const cycle = SWEEP_MS + REST_MS;
    expect(playhead(0).pos).toBe(0);
    expect(playhead(SWEEP_MS).pos).toBe(1);
    expect(playhead(SWEEP_MS + REST_MS / 2).pos).toBe(1);
    expect(playhead(1234).pos).toBeCloseTo(playhead(1234 + cycle).pos, 9);
    let prev = -1;
    for (let t = 0; t <= SWEEP_MS; t += 100) {
      expect(playhead(t).pos).toBeGreaterThanOrEqual(prev);
      prev = playhead(t).pos;
    }
    // It fades in as it leaves and out before it starts again: no jump back.
    expect(playhead(0).alpha).toBe(0);
    expect(playhead(cycle - 1).alpha).toBeLessThan(0.02);
    expect(playhead(SWEEP_MS / 2).alpha).toBe(1);
  });

  it("today's pulse grows and fades every PULSE_MS", () => {
    expect(pulse(0).r).toBe(0);
    expect(pulse(PULSE_MS * 0.5).r).toBeGreaterThan(0.5);
    expect(pulse(PULSE_MS - 1).alpha).toBeLessThan(0.02);
    expect(pulse(PULSE_MS + 300).r).toBeCloseTo(pulse(300).r, 9);
  });
});

describe("slowRaster (adaptive quality)", () => {
  const frames = (n: number, ms: number) => Array<number>(n).fill(ms);
  it("is false for a display-paced loop, at 60 and at 120 Hz, and at 30 fps", () => {
    expect(slowRaster(frames(120, 16.7))).toBe(false);
    expect(slowRaster(frames(240, 8.3))).toBe(false);
    expect(slowRaster(frames(60, 33.4))).toBe(false);
    expect(SLOW_FRAME_MS).toBeGreaterThan(33.4);
  });
  it("is true once the last second has been mostly slow frames (software raster, a weak phone)", () => {
    expect(slowRaster(frames(5, 200))).toBe(true);
    expect(slowRaster([...frames(4, 16.7), ...frames(12, 90)])).toBe(true);
    // Only the last second counts: a fast start does not hide a slow present.
    expect(slowRaster([...frames(120, 16.7), ...frames(6, 200)])).toBe(true);
  });
  it("ignores a long frame or two (a GC pause, a busy main thread), and exactly half", () => {
    expect(slowRaster([1000, 16.7, 16.7, 16.7])).toBe(false);
    expect(slowRaster([...frames(50, 16.7), 400, 250, ...frames(10, 16.7)])).toBe(false);
    expect(slowRaster([600, 600, 16.7, 16.7])).toBe(false);
    // Slow in the past, fast now.
    expect(slowRaster([...frames(10, 200), ...frames(120, 16.7)])).toBe(false);
  });
  it("decides nothing before a full second and a few frames", () => {
    expect(slowRaster([])).toBe(false);
    expect(slowRaster(frames(3, 200))).toBe(false);
    expect(slowRaster(frames(3, 900))).toBe(false);
    expect(SLOW_SPAN_MS).toBe(1000);
    expect(SLOW_MIN_FRAMES).toBe(4);
  });
});
