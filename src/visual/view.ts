// The hero field's view: a bounded sway around a resting pose (never a turn), a small per-point drift, the camera
// projection (the share card's camera, src/scripts/galaxy-scene.ts), depth cues, the edge fade into the page, and the
// framing that keeps the cloud inside its canvas. The WebGL vertex shader (src/visual/field-gl.ts) mirrors these.
import { FOV } from "../scripts/galaxy-scene.ts";

/** The resting pose, in radians. */
export const POSE = { rotX: 0.26, rotY: 0.28 } as const;
/** Largest sway away from the pose, in radians. */
export const SWAY = { x: 0.06, y: 0.34 } as const;
/** Largest extra turn from the pointer (x turns about Y, y tilts about X), in radians. */
export const PARALLAX = { x: 0.08, y: 0.14 } as const;
/** Largest drift of a point from its place, per axis, in layout units (the cloud spans [-1, 1]). */
export const WOBBLE = 0.022;

const TAU = Math.PI * 2;

/** The pose at `t` seconds: two slow, incommensurate swings, so the motion never visibly repeats. */
export function sway(t: number) {
  return {
    rotY: POSE.rotY + SWAY.y * (0.78 * Math.sin((TAU * t) / 52) + 0.22 * Math.sin((TAU * t) / 19 + 1.7)),
    rotX: POSE.rotX + SWAY.x * (0.7 * Math.sin((TAU * t) / 41 + 0.9) + 0.3 * Math.sin((TAU * t) / 23 + 2.6)),
  };
}

/** A point's drift at `t` seconds; `seed` in [0, 1) puts each point out of step with the others. */
export function wobble(seed: number, t: number): [number, number, number] {
  return [
    WOBBLE * Math.sin(t * 0.53 + seed * 6.2832),
    WOBBLE * Math.sin(t * 0.41 + seed * 12.566 + 1.3),
    WOBBLE * Math.sin(t * 0.37 + seed * 18.85 + 2.1),
  ];
}

/** Where the cloud sits in its canvas: centre (CSS px) and the side of the square stage it is projected into. */
export interface Frame {
  cx: number;
  cy: number;
  s: number;
}

const F = 1 / Math.tan(((FOV / 2) * Math.PI) / 180);

/** Rotation about Y then X, camera on +z at `camZ` looking at the origin: CSS px and depth. */
export function project(x: number, y: number, z: number, rotX: number, rotY: number, camZ: number, f: Frame) {
  const [cy, sy, cx, sx] = [Math.cos(rotY), Math.sin(rotY), Math.cos(rotX), Math.sin(rotX)];
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const y2 = y * cx - z1 * sx;
  const depth = camZ - (y * sx + z1 * cx);
  return { x: f.cx + ((x1 * F) / depth) * (f.s / 2), y: f.cy - ((y2 * F) / depth) * (f.s / 2), depth };
}

/** Near points are larger (k, 1 at the cloud's centre depth) and fully bright; the farthest fade to 0.38. */
export function depthCue(depth: number, camZ: number, radius: number) {
  const far = Math.min(1, Math.max(0, (depth - (camZ - radius)) / (2 * radius)));
  return { k: camZ / depth, alpha: 1 - 0.62 * far };
}

export interface Fade {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const ramp = (u: number, width: number) => {
  if (width <= 0) return u >= 0 ? 1 : 0;
  const v = Math.min(1, Math.max(0, u / width));
  return v * v * (3 - 2 * v);
};

/** How much of a point at (x, y) shows: 1 inside, easing to 0 over each edge's share of the canvas. */
export const edgeFade = (x: number, y: number, w: number, h: number, f: Fade) =>
  ramp(x / w, f.left) * ramp(1 - x / w, f.right) * ramp(y / h, f.top) * ramp(1 - y / h, f.bottom);

/** Halo radius of a point at the centre depth, in CSS px, for a stage of `size`. */
export const haloPx = (size: number) => Math.min(22, Math.max(10, size * 0.036));

/**
 * The cloud's half-extent as a share of the stage side (ex, ey), and the largest depth scale (kmax), over every pose
 * the sway and the pointer can reach, with each point drifted outwards as far as it can go.
 */
export function extent(xyz: Float32Array, camZ: number) {
  const frame = { cx: 0, cy: 0, s: 1 };
  let ex = 0;
  let ey = 0;
  let kmax = 0;
  const RX = SWAY.x + PARALLAX.x;
  const RY = SWAY.y + PARALLAX.y;
  for (let a = -1; a <= 1; a += 0.25)
    for (let b = -1; b <= 1; b += 1 / 24) {
      const rotX = POSE.rotX + a * RX;
      const rotY = POSE.rotY + b * RY;
      for (let i = 0; i < xyz.length; i += 3) {
        const [x, y, z] = [xyz[i], xyz[i + 1], xyz[i + 2]];
        const p = project(x + Math.sign(x) * WOBBLE, y + Math.sign(y) * WOBBLE, z + Math.sign(z) * WOBBLE, rotX, rotY, camZ, frame);
        ex = Math.max(ex, Math.abs(p.x));
        ey = Math.max(ey, Math.abs(p.y));
        kmax = Math.max(kmax, camZ / p.depth);
      }
    }
  // Poses between the samples can reach a little further.
  return { ex: ex * 1.03, ey: ey * 1.03, kmax };
}

/**
 * Centres the cloud on `focus` at the focus size, shrunk only as far as needed to keep every point and its halo
 * (`halo` px at the centre depth) inside the w x h canvas.
 */
export function fitFrame(
  w: number,
  h: number,
  focus: { x: number; y: number; size: number },
  ext: { ex: number; ey: number; kmax: number },
  halo: number,
): Frame {
  const m = halo * ext.kmax;
  const s = Math.min(
    focus.size,
    (focus.x - m) / ext.ex,
    (w - focus.x - m) / ext.ex,
    (focus.y - m) / ext.ey,
    (h - focus.y - m) / ext.ey,
  );
  return { cx: focus.x, cy: focus.y, s: Math.max(0, s) };
}
