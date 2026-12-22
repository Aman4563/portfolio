// What both hero-field renderers (raw WebGL, and the 2D canvas fallback) draw each frame, and the shared constants.
import type { Palette, RGB } from "./color.ts";
import type { Edge } from "./graph.ts";
import type { Fade, Frame } from "./view.ts";

/** Static input: the points (layout units), their colour slot (0 lumen, 1 finresearch, 2 project) and the links. */
export interface FieldData {
  xyz: Float32Array;
  slot: Uint8Array;
  edges: Edge[];
  /** Per-edge weight in [0, 1]: long links (bridges between clusters) are drawn fainter. */
  weight: Float32Array;
}

/** A pulse to draw: on edge `edge`, from end `from` (0 = edges[edge][0]) at progress `u` in [0, 1]. */
export interface PulseDraw {
  edge: number;
  from: 0 | 1;
  u: number;
  alpha: number;
}

export interface DrawState {
  /** Seconds of animated time (drives the per-point drift). */
  t: number;
  rotX: number;
  rotY: number;
  camZ: number;
  radius: number;
  frame: Frame;
  fade: Fade;
  /** Overall strength (lower behind the headline on phones). */
  intensity: number;
  /** 0 to 1: points, then links, fade in on first show. */
  intro: number;
  /** Point size scale: sigma of the halo and radius of the core at the centre depth, CSS px. */
  sigma: number;
  core: number;
  /** Per point, 0 to 1: hovered, neighbour of the hovered, or just reached by a pulse. */
  lit: Float32Array;
  /** Per edge, 0 to 1: touches the hovered point. */
  linkLit: Float32Array;
  pulses: PulseDraw[];
  /**
   * Boxes in CSS px (x0, y0, x1, y1 each, at most DIM_BOXES) where the field keeps only `dimKeep` of its strength,
   * easing back over DIM_SOFT px outside them: the headline's emphasised words on phones.
   */
  dim: number[];
  dimKeep: number;
}

export interface FieldRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly kind: "webgl" | "2d";
  /** WebGL running on the CPU (SwiftShader and the like, where the GPU is blocklisted): draw at 1x to keep up. */
  readonly software: boolean;
  resize(width: number, height: number, dpr: number): void;
  setPalette(p: Palette): void;
  draw(s: DrawState): void;
  dispose(): void;
}

export const DIM_BOXES = 3;
export const DIM_SOFT = 14;

/** Halo quads reach this many sigmas from the centre (the wide bloom is 2 sigma, so its tail is cut below 1%). */
export const QUAD_SIGMAS = 4.4;
/** Line half-width in CSS px, before the lit boost. */
export const LINE_HW = 0.55;

/** Each point's drift phase: the golden-ratio sequence spreads them evenly, so neighbours drift out of step. */
export const seedOf = (i: number) => (i * 0.6180339887 + 0.137) % 1;

/** Colours per slot for a palette, in slot order. */
export const slotColors = (p: Palette): { core: RGB; halo: RGB }[] => [p.source.lumen, p.source.finresearch, p.source.project];
