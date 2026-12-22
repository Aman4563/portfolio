// The embedding camera, shared by the hero field (src/visual/view.ts mirrors projectPoint in a movable frame) and the
// share card (src/pages/og.astro), so both show the same cloud from the same lens.

/** Vertical field of view, degrees. */
export const FOV = 34;
/** Point diameter in CSS px at the cloud's centre depth for a stage of this height (the share card's dots). */
export const pointPx = (stageHeight: number) => 7 * Math.min(1, Math.max(0.7, stageHeight / 400));
/** Far enough that the bounding sphere stays inside the stage at any rotation. */
export const cameraDistance = (radius: number) => (radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.04;

/**
 * Euler XYZ rotation (about Y, then about X), camera on +z at `camZ` looking at the origin, vertical field of view FOV.
 * Returns CSS px in a w x h stage and the depth.
 */
export function projectPoint(x: number, y: number, z: number, rotX: number, rotY: number, camZ: number, w: number, h: number) {
  const [cy, sy, cx, sx] = [Math.cos(rotY), Math.sin(rotY), Math.cos(rotX), Math.sin(rotX)];
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const y2 = y * cx - z1 * sx;
  const depth = camZ - (y * sx + z1 * cx);
  const f = 1 / Math.tan(((FOV / 2) * Math.PI) / 180);
  return { x: ((x1 * f) / (w / h) / depth + 1) * 0.5 * w, y: (1 - (y2 * f) / depth) * 0.5 * h, depth };
}

export const radiusOf = (xyz: Float32Array) => {
  let r = 0;
  for (let i = 0; i < xyz.length; i += 3) r = Math.max(r, Math.hypot(xyz[i], xyz[i + 1], xyz[i + 2]));
  return r || 1;
};

/** The view the share card draws. */
export const START_VIEW = { rotX: 0.38, rotY: 0.6 } as const;
