// 2D canvas fallback for the hero field, for browsers without WebGL: the same projection, drift, fade, colours and
// glow profile as the WebGL renderer, with each glow pre-rendered once per colour and stamped with drawImage.
import { mix, type Palette, type RGB } from "./color.ts";
import { DIM_SOFT, QUAD_SIGMAS, seedOf, slotColors, type DrawState, type FieldData, type FieldRenderer } from "./scene.ts";
import { depthCue, edgeFade, project, wobble } from "./view.ts";

const SPRITE = 72; // px: the stamp's side; it is scaled to each point's size
const css = (c: RGB, a = 1) => `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${a})`;

/** One glow stamp, premultiplied, with the WebGL fragment shader's profile (core over halo plus bloom). */
function stamp(core: RGB, halo: RGB, p: Palette, coreRatio: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(SPRITE, SPRITE);
  const sig = SPRITE / 2 / QUAD_SIGMAS;
  const coreR = sig * coreRatio;
  for (let y = 0; y < SPRITE; y++)
    for (let x = 0; x < SPRITE; x++) {
      const d = Math.hypot(x + 0.5 - SPRITE / 2, y + 0.5 - SPRITE / 2);
      const h = Math.min(1, Math.exp((-0.5 * d * d) / (sig * sig)) * p.haloAlpha + Math.exp((-0.5 * d * d) / (4 * sig * sig)) * p.bloomAlpha);
      const t = Math.min(1, Math.max(0, (d - (coreR - 0.7)) / 1.4));
      const k = (1 - t * t * (3 - 2 * t)) * p.coreAlpha;
      const a = k + h * (1 - k);
      const o = (y * SPRITE + x) * 4;
      // ImageData is unpremultiplied: store colour = premultiplied / alpha.
      for (let ch = 0; ch < 3; ch++) img.data[o + ch] = a > 0 ? Math.round(((core[ch] * k + halo[ch] * h * (1 - k)) / a) * 255) : 0;
      img.data[o + 3] = Math.round(a * 255);
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function create2DRenderer(data: FieldData, palette: Palette): FieldRenderer {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const { xyz, slot, edges, weight } = data;
  const n = slot.length;
  let pal = palette;
  let size = { w: 1, h: 1, dpr: 1 };
  let stamps: HTMLCanvasElement[] = [];
  let hotStamps: HTMLCanvasElement[] = [];
  let lastRatio = -1;
  const sx = new Float32Array(n);
  const sy = new Float32Array(n);
  const sk = new Float32Array(n);
  const sa = new Float32Array(n);
  const order = Array.from({ length: n }, (_, i) => i);
  const depth = new Float32Array(n);

  const build = (ratio: number) => {
    lastRatio = ratio;
    stamps = slotColors(pal).map((c) => stamp(c.core, c.halo, pal, ratio));
    hotStamps = slotColors(pal).map((c) => stamp(mix(c.core, pal.hot, pal.hotMix), c.halo, pal, ratio * 1.2));
  };

  const at = (i: number, t: number, s: DrawState) => {
    const w = wobble(seedOf(i), t);
    return project(xyz[i * 3] + w[0], xyz[i * 3 + 1] + w[1], xyz[i * 3 + 2] + w[2], s.rotX, s.rotY, s.camZ, s.frame);
  };

  return {
    canvas,
    kind: "2d",
    software: false,
    resize(w, h, dpr) {
      // Setting a canvas's size clears it, even to the same value: leave an unchanged canvas (and its still frame) be.
      if (w === size.w && h === size.h && dpr === size.dpr) return;
      size = { w, h, dpr };
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
    },
    setPalette(p) {
      pal = p;
      lastRatio = -1;
    },
    draw(s) {
      const ratio = s.core / s.sigma;
      if (Math.abs(ratio - lastRatio) > 1e-3) build(ratio);
      const { w, h, dpr } = size;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = pal.blend === "add" ? "lighter" : "source-over";
      for (let i = 0; i < n; i++) {
        const p = at(i, s.t, s);
        const cue = depthCue(p.depth, s.camZ, s.radius);
        sx[i] = p.x;
        sy[i] = p.y;
        sk[i] = cue.k;
        depth[i] = p.depth;
        const intro = Math.min(1, Math.max(0, (s.intro - seedOf(i) * 0.55) / 0.45));
        sa[i] = Math.min(1, Math.max(cue.alpha, s.lit[i]) * edgeFade(p.x, p.y, w, h, s.fade) * s.intensity * intro * intro * (3 - 2 * intro));
      }
      // Links.
      const linkIntro = Math.min(1, Math.max(0, (s.intro - 0.45) / 0.55));
      ctx.lineCap = "round";
      const cols = slotColors(pal);
      edges.forEach(([a, b], e) => {
        const lit = s.linkLit[e];
        const alpha = Math.min(1, pal.linkAlpha * weight[e] * (1 + 2.2 * lit) * linkIntro * Math.min(sa[a], sa[b]) * 1.15);
        if (alpha < 0.004) return;
        ctx.strokeStyle = css(mix(mix(cols[slot[a]].halo, cols[slot[b]].halo, 0.5), pal.hot, pal.hotMix * lit), alpha);
        ctx.lineWidth = 1.1 * (1 + 0.7 * lit);
        ctx.beginPath();
        ctx.moveTo(sx[a], sy[a]);
        ctx.lineTo(sx[b], sy[b]);
        ctx.stroke();
      });
      // Pulse trails.
      for (const p of s.pulses) {
        const [ea, eb] = edges[p.edge];
        const [a, b] = p.from === 0 ? [ea, eb] : [eb, ea];
        const u0 = Math.max(0, p.u - 0.32);
        const x0 = sx[a] + (sx[b] - sx[a]) * u0;
        const y0 = sy[a] + (sy[b] - sy[a]) * u0;
        const x1 = sx[a] + (sx[b] - sx[a]) * p.u;
        const y1 = sy[a] + (sy[b] - sy[a]) * p.u;
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        const c = mix(cols[slot[b]].halo, pal.hot, pal.hotMix);
        const fade = edgeFade(x1, y1, w, h, s.fade) * s.intensity;
        g.addColorStop(0, css(c, 0));
        g.addColorStop(1, css(c, Math.min(1, pal.pulseAlpha * 0.8 * p.alpha * fade)));
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      // Points, back to front.
      for (let i = 0; i < n; i++) order[i] = i;
      order.sort((x, y) => depth[y] - depth[x]);
      for (const i of order) {
        if (sa[i] < 0.004) continue;
        const r = s.sigma * sk[i] * (1 + 0.45 * s.lit[i]) * QUAD_SIGMAS;
        ctx.globalAlpha = sa[i];
        ctx.drawImage(s.lit[i] > 0.05 ? hotStamps[slot[i]] : stamps[slot[i]], sx[i] - r, sy[i] - r, 2 * r, 2 * r);
      }
      // Pulse heads.
      for (const p of s.pulses) {
        const [ea, eb] = edges[p.edge];
        const [a, b] = p.from === 0 ? [ea, eb] : [eb, ea];
        const x = sx[a] + (sx[b] - sx[a]) * p.u;
        const y = sy[a] + (sy[b] - sy[a]) * p.u;
        const k = sk[a] + (sk[b] - sk[a]) * p.u;
        const r = s.sigma * k * 0.85 * p.alpha * QUAD_SIGMAS;
        ctx.globalAlpha = Math.min(1, edgeFade(x, y, w, h, s.fade) * s.intensity);
        if (r > 0.2) ctx.drawImage(hotStamps[slot[b]], x - r, y - r, 2 * r, 2 * r);
      }
      // Dim boxes: nested destination-out rects, a stepped version of the WebGL renderer's soft edge.
      if (s.dimKeep < 1 && s.dim.length) {
        ctx.globalCompositeOperation = "destination-out";
        const steps = 4;
        ctx.globalAlpha = 1 - s.dimKeep ** (1 / steps);
        for (let b = 0; b + 3 < s.dim.length; b += 4)
          for (let k = 0; k < steps; k++) {
            const m = (DIM_SOFT * (steps - 1 - k)) / steps;
            ctx.fillRect(s.dim[b] - m, s.dim[b + 1] - m, s.dim[b + 2] - s.dim[b] + 2 * m, s.dim[b + 3] - s.dim[b + 1] + 2 * m);
          }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      void weight;
    },
    dispose() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
