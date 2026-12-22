// Raw WebGL renderer for the hero field: soft glowing point sprites and feathered link quads, projected in the vertex
// shader from static buffers (the same camera, sway, drift and edge fade as src/visual/view.ts). Per frame the CPU
// writes only uniforms, the few pulse quads and, when they change, the per-point and per-link highlight values.
import { mix, type Palette, type RGB } from "./color.ts";
import { DIM_BOXES, DIM_SOFT, LINE_HW, QUAD_SIGMAS, seedOf, slotColors, type DrawState, type FieldData, type FieldRenderer } from "./scene.ts";
import { WOBBLE } from "./view.ts";
import { FOV } from "../scripts/galaxy-scene.ts";

const COMMON = /* glsl */ `
precision highp float;
uniform mat3 uRot;
uniform vec3 uFrame;
uniform vec2 uView;
uniform vec4 uFade;
uniform float uCamZ, uF, uRadius, uTime, uWob, uIntensity, uIntro;
varying vec2 vPos;
vec3 wob(float s) {
  return uWob * vec3(sin(uTime * 0.53 + s * 6.2832), sin(uTime * 0.41 + s * 12.566 + 1.3), sin(uTime * 0.37 + s * 18.85 + 2.1));
}
float ramp(float u, float w) {
  if (w <= 0.0) return step(0.0, u);
  float v = clamp(u / w, 0.0, 1.0);
  return v * v * (3.0 - 2.0 * v);
}
float edgeFade(vec2 c) {
  vec2 q = c / uView;
  return ramp(q.x, uFade.x) * ramp(1.0 - q.x, uFade.y) * ramp(q.y, uFade.z) * ramp(1.0 - q.y, uFade.w);
}
// CSS px position (xy) and depth (z) of a point, as project() in view.ts.
vec3 proj(vec3 p) {
  vec3 r = uRot * p;
  float depth = uCamZ - r.z;
  float s = uF / depth * uFrame.z * 0.5;
  return vec3(uFrame.x + r.x * s, uFrame.y - r.y * s, depth);
}
float depthAlpha(float depth) {
  return 1.0 - 0.62 * clamp((depth - (uCamZ - uRadius)) / (2.0 * uRadius), 0.0, 1.0);
}
vec4 clip(vec2 px) {
  return vec4(px.x / uView.x * 2.0 - 1.0, 1.0 - px.y / uView.y * 2.0, 0.0, 1.0);
}
`;

const SPRITE_VS = /* glsl */ `${COMMON}
attribute vec3 aA;
attribute vec3 aB;
attribute vec2 aSeed;
attribute float aU;
attribute vec2 aCorner;
attribute vec3 aCore;
attribute vec3 aHalo;
attribute float aSize;
attribute float aLit;
uniform float uSigma, uCoreR;
uniform vec3 uHot;
uniform float uHotMix;
varying vec2 vPx;
varying float vSig, vCoreR, vA;
varying vec3 vCore, vHalo;
void main() {
  vec3 p = mix(aA + wob(aSeed.x), aB + wob(aSeed.y), aU);
  vec3 c = proj(p);
  float k = uCamZ / c.z;
  vSig = uSigma * k * aSize * (1.0 + 0.45 * aLit);
  vCoreR = uCoreR * k * aSize * (1.0 + 0.6 * aLit);
  vPx = aCorner * vSig * ${QUAD_SIGMAS.toFixed(2)};
  float intro = smoothstep(aSeed.x * 0.55, aSeed.x * 0.55 + 0.45, uIntro);
  vA = clamp(max(depthAlpha(c.z), aLit) * edgeFade(c.xy) * uIntensity * intro, 0.0, 1.0);
  vCore = mix(aCore, uHot, uHotMix * aLit);
  vHalo = aHalo;
  vPos = c.xy + vPx;
  gl_Position = clip(vPos);
}`;

const SPRITE_FS = /* glsl */ `
precision mediump float;
uniform float uCoreA, uHaloA, uBloomA;
varying vec2 vPx;
varying float vSig, vCoreR, vA;
varying vec3 vCore, vHalo;
void main() {
  float d = length(vPx);
  float halo = exp(-0.5 * d * d / (vSig * vSig)) * uHaloA;
  float b = 2.0 * vSig;
  float bloom = exp(-0.5 * d * d / (b * b)) * uBloomA;
  float core = (1.0 - smoothstep(vCoreR - 0.7, vCoreR + 0.7, d)) * uCoreA;
  float h = min(1.0, halo + bloom);
  float a = core + h * (1.0 - core);
  vec3 rgb = vCore * core + vHalo * h * (1.0 - core);
  gl_FragColor = vec4(rgb, a) * vA;
}`;

const LINE_VS = /* glsl */ `${COMMON}
attribute vec3 aA;
attribute vec3 aB;
attribute vec2 aSeed;
attribute vec2 aSpan;
attribute float aEnd;
attribute float aSide;
attribute vec3 aColA;
attribute vec3 aColB;
attribute vec2 aW;
attribute float aLit;
uniform float uLinkA, uHalfW, uHotMix;
uniform vec3 uHot;
varying float vDist, vHw, vA;
varying vec3 vCol;
void main() {
  vec3 pa = aA + wob(aSeed.x);
  vec3 pb = aB + wob(aSeed.y);
  vec3 c0 = proj(mix(pa, pb, aSpan.x));
  vec3 c1 = proj(mix(pa, pb, aSpan.y));
  vec2 dir = c1.xy - c0.xy;
  float len = length(dir);
  dir = len > 1e-3 ? dir / len : vec2(1.0, 0.0);
  vec2 n = vec2(-dir.y, dir.x);
  vec3 c = mix(c0, c1, aEnd);
  vHw = uHalfW * (1.0 + 0.7 * aLit);
  vDist = aSide * (vHw + 1.0);
  float intro = smoothstep(0.45, 1.0, uIntro);
  float w = mix(aW.x, aW.y, aEnd);
  vA = clamp(uLinkA * depthAlpha(c.z) * w * (1.0 + 2.2 * aLit) * edgeFade(c.xy) * uIntensity * intro, 0.0, 1.0);
  vCol = mix(mix(aColA, aColB, mix(aSpan.x, aSpan.y, aEnd)), uHot, uHotMix * aLit);
  vPos = c.xy + n * vDist;
  gl_Position = clip(vPos);
}`;

const LINE_FS = /* glsl */ `
precision mediump float;
varying float vDist, vHw, vA;
varying vec3 vCol;
void main() {
  float cov = clamp(vHw + 0.5 - abs(vDist), 0.0, 1.0);
  gl_FragColor = vec4(vCol, 1.0) * vA * cov;
}`;

// The dim boxes are applied once to the finished field (dst *= dimAt), not per sprite: per-sprite dimming lets
// overlapping sprites build coverage back up, so only a pass over the result bounds the field by dimKeep there.
const DIM_VS = /* glsl */ `
precision highp float;
attribute vec2 aP;
uniform vec2 uView;
varying vec2 vPos;
void main() {
  vPos = vec2((aP.x + 1.0) * 0.5 * uView.x, (1.0 - aP.y) * 0.5 * uView.y);
  gl_Position = vec4(aP, 0.0, 1.0);
}`;

const DIM_FS = /* glsl */ `
precision highp float;
uniform vec4 uDim[${DIM_BOXES}];
uniform float uDimKeep;
varying vec2 vPos;
// The field's strength at p: dimKeep inside a dim box, easing back to 1 over DIM_SOFT px outside it.
float dimAt(vec2 p) {
  float m = 0.0;
  for (int i = 0; i < ${DIM_BOXES}; i++) {
    vec4 r = uDim[i];
    vec2 d = max(r.xy - p, p - r.zw);
    m = max(m, 1.0 - smoothstep(0.0, ${DIM_SOFT.toFixed(1)}, max(d.x, d.y)));
  }
  return mix(1.0, uDimKeep, m);
}
void main() {
  gl_FragColor = vec4(dimAt(vPos));
}`;

type GL = WebGLRenderingContext;

function program(gl: GL, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link failed");
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  const u: Record<string, WebGLUniformLocation> = {};
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i)!;
    u[info.name] = gl.getUniformLocation(p, info.name)!;
  }
  return { p, u, attr: (name: string) => gl.getAttribLocation(p, name) };
}

/** An interleaved float layout: attribute names and sizes, in order. */
type Layout = [string, number][];
const SPRITE: Layout = [
  ["aA", 3],
  ["aB", 3],
  ["aSeed", 2],
  ["aU", 1],
  ["aCorner", 2],
  ["aCore", 3],
  ["aHalo", 3],
  ["aSize", 1],
];
const LINE: Layout = [
  ["aA", 3],
  ["aB", 3],
  ["aSeed", 2],
  ["aSpan", 2],
  ["aEnd", 1],
  ["aSide", 1],
  ["aColA", 3],
  ["aColB", 3],
  ["aW", 2],
];
const stride = (l: Layout) => l.reduce((a, [, n]) => a + n, 0);
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const QUAD_ENDS = [
  [0, -1],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** Index buffer for `count` quads of 4 vertices. */
const quadIndices = (count: number) => {
  const out = new Uint16Array(count * 6);
  for (let q = 0; q < count; q++) out.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
  return out;
};

/** Null when WebGL is unavailable or a shader fails: the caller falls back to the 2D canvas. */
export function createGLRenderer(data: FieldData, palette: Palette, maxPulses: number): FieldRenderer | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  }) as GL | null;
  if (!gl) return null;
  let sprite: ReturnType<typeof program>;
  let line: ReturnType<typeof program>;
  let dim: ReturnType<typeof program>;
  try {
    sprite = program(gl, SPRITE_VS, SPRITE_FS);
    line = program(gl, LINE_VS, LINE_FS);
    dim = program(gl, DIM_VS, DIM_FS);
  } catch {
    return null;
  }
  const { xyz, slot, edges, weight } = data;
  const n = slot.length;
  const E = edges.length;
  let pal = palette;
  let size = { w: 1, h: 1, dpr: 1 };

  const buf = (target: number, dataArr: ArrayBufferView | number, usage: number) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(target, b);
    if (typeof dataArr === "number") gl.bufferData(target, dataArr, usage);
    else gl.bufferData(target, dataArr as unknown as BufferSource, usage);
    return b;
  };

  // Static geometry: point quads and link quads. Colours are rewritten on a theme change.
  const SS = stride(SPRITE);
  const LS = stride(LINE);
  const pointVerts = new Float32Array(n * 4 * SS);
  const linkVerts = new Float32Array(E * 4 * LS);
  const pulseSpriteVerts = new Float32Array(maxPulses * 4 * SS);
  const pulseLineVerts = new Float32Array(maxPulses * 4 * LS);
  const pointLit = new Float32Array(n * 4);
  const linkLit = new Float32Array(E * 4);
  const pulseLit = new Float32Array(maxPulses * 4).fill(1);

  const P = (i: number, k: number) => xyz[i * 3 + k];
  const writePoints = () => {
    const cols = slotColors(pal);
    let o = 0;
    for (let i = 0; i < n; i++) {
      const c = cols[slot[i]];
      for (const [cx, cy] of CORNERS) {
        pointVerts.set([P(i, 0), P(i, 1), P(i, 2), P(i, 0), P(i, 1), P(i, 2), seedOf(i), seedOf(i), 0, cx, cy, ...c.core, ...c.halo, 1], o);
        o += SS;
      }
    }
  };
  const writeLinks = () => {
    const cols = slotColors(pal);
    let o = 0;
    edges.forEach(([a, b], e) => {
      const ca = cols[slot[a]].halo;
      const cb = cols[slot[b]].halo;
      for (const [end, side] of QUAD_ENDS) {
        linkVerts.set(
          [P(a, 0), P(a, 1), P(a, 2), P(b, 0), P(b, 1), P(b, 2), seedOf(a), seedOf(b), 0, 1, end, side, ...ca, ...cb, weight[e], weight[e]],
          o,
        );
        o += LS;
      }
    });
  };
  writePoints();
  writeLinks();

  const pointBuf = buf(gl.ARRAY_BUFFER, pointVerts, gl.STATIC_DRAW);
  const linkBuf = buf(gl.ARRAY_BUFFER, linkVerts, gl.STATIC_DRAW);
  const pulseSpriteBuf = buf(gl.ARRAY_BUFFER, pulseSpriteVerts.byteLength, gl.DYNAMIC_DRAW);
  const pulseLineBuf = buf(gl.ARRAY_BUFFER, pulseLineVerts.byteLength, gl.DYNAMIC_DRAW);
  const pointLitBuf = buf(gl.ARRAY_BUFFER, pointLit, gl.DYNAMIC_DRAW);
  const linkLitBuf = buf(gl.ARRAY_BUFFER, linkLit, gl.DYNAMIC_DRAW);
  const pulseLitBuf = buf(gl.ARRAY_BUFFER, pulseLit, gl.STATIC_DRAW);
  const quadCount = Math.max(n, E, maxPulses);
  const indexBuf = buf(gl.ELEMENT_ARRAY_BUFFER, quadIndices(quadCount), gl.STATIC_DRAW);
  // Points are drawn back to front on the light theme ("over" blending); this index buffer holds that order.
  const order = Array.from({ length: n }, (_, i) => i);
  const depthKey = new Float32Array(n);
  const sortedIdx = new Uint16Array(n * 6);
  const sortedBuf = buf(gl.ELEMENT_ARRAY_BUFFER, sortedIdx, gl.DYNAMIC_DRAW);

  const bindLayout = (prog: ReturnType<typeof program>, layout: Layout, vbo: WebGLBuffer, litBuf: WebGLBuffer) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const st = stride(layout) * 4;
    let off = 0;
    for (const [name, sz] of layout) {
      const loc = prog.attr(name);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, st, off);
      }
      off += sz * 4;
    }
    const lit = prog.attr("aLit");
    gl.bindBuffer(gl.ARRAY_BUFFER, litBuf);
    gl.enableVertexAttribArray(lit);
    gl.vertexAttribPointer(lit, 1, gl.FLOAT, false, 4, 0);
  };
  const disableAll = () => {
    const max = gl.getParameter(gl.MAX_VERTEX_ATTRIBS) as number;
    for (let i = 0; i < max; i++) gl.disableVertexAttribArray(i);
  };

  const rot = new Float32Array(9);
  const dimBoxes = new Float32Array(DIM_BOXES * 4);
  const dimQuad = buf(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  const F = 1 / Math.tan(((FOV / 2) * Math.PI) / 180);
  const setCommon = (prog: ReturnType<typeof program>, s: DrawState) => {
    const u = prog.u;
    gl.uniformMatrix3fv(u.uRot, false, rot);
    gl.uniform3f(u.uFrame, s.frame.cx, s.frame.cy, s.frame.s);
    gl.uniform2f(u.uView, size.w, size.h);
    gl.uniform4f(u.uFade, s.fade.left, s.fade.right, s.fade.top, s.fade.bottom);
    gl.uniform1f(u.uCamZ, s.camZ);
    gl.uniform1f(u.uF, F);
    gl.uniform1f(u.uRadius, s.radius);
    gl.uniform1f(u.uTime, s.t);
    gl.uniform1f(u.uWob, WOBBLE);
    gl.uniform1f(u.uIntensity, s.intensity);
    gl.uniform1f(u.uIntro, s.intro);
    gl.uniform3fv(u.uHot, pal.hot);
    gl.uniform1f(u.uHotMix, pal.hotMix);
  };

  let lastLit = new Float32Array(0);
  let lastLinkLit = new Float32Array(0);
  const changed = (a: Float32Array, b: Float32Array) => a.length !== b.length || a.some((v, i) => v !== b[i]);

  const writePulses = (s: DrawState) => {
    const cols = slotColors(pal);
    let o = 0;
    let q = 0;
    for (const p of s.pulses.slice(0, maxPulses)) {
      const [ea, eb] = edges[p.edge];
      const [a, b] = p.from === 0 ? [ea, eb] : [eb, ea];
      const c = cols[slot[b]];
      for (const [cx, cy] of CORNERS) {
        pulseSpriteVerts.set(
          [P(a, 0), P(a, 1), P(a, 2), P(b, 0), P(b, 1), P(b, 2), seedOf(a), seedOf(b), p.u, cx, cy, ...mix(c.core, pal.hot, pal.hotMix), ...c.halo, 0.85 * p.alpha],
          o,
        );
        o += SS;
      }
      q++;
    }
    let ol = 0;
    for (const p of s.pulses.slice(0, maxPulses)) {
      const [ea, eb] = edges[p.edge];
      const [a, b] = p.from === 0 ? [ea, eb] : [eb, ea];
      const ca = cols[slot[a]].halo;
      const cb = cols[slot[b]].halo;
      for (const [end, side] of QUAD_ENDS) {
        pulseLineVerts.set(
          [P(a, 0), P(a, 1), P(a, 2), P(b, 0), P(b, 1), P(b, 2), seedOf(a), seedOf(b), Math.max(0, p.u - 0.32), p.u, end, side, ...ca, ...cb, 0, p.alpha],
          ol,
        );
        ol += LS;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, pulseSpriteBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pulseSpriteVerts.subarray(0, q * 4 * SS));
    gl.bindBuffer(gl.ARRAY_BUFFER, pulseLineBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pulseLineVerts.subarray(0, q * 4 * LS));
    return q;
  };

  const sortBackToFront = (s: DrawState) => {
    for (let i = 0; i < n; i++) depthKey[i] = rot[2] * P(i, 0) + rot[5] * P(i, 1) + rot[8] * P(i, 2); // rotated z
    order.sort((x, y) => depthKey[x] - depthKey[y]);
    order.forEach((i, k) => sortedIdx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], k * 6));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sortedBuf);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, sortedIdx);
    void s;
  };

  let lost = false;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    lost = true;
  });

  return {
    canvas,
    kind: "webgl",
    resize(w, h, dpr) {
      // Setting a canvas's size clears it, even to the same value: leave an unchanged canvas (and its still frame) be.
      if (w === size.w && h === size.h && dpr === size.dpr) return;
      size = { w, h, dpr };
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    setPalette(p) {
      pal = p;
      writePoints();
      writeLinks();
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pointVerts);
      gl.bindBuffer(gl.ARRAY_BUFFER, linkBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, linkVerts);
    },
    draw(s) {
      if (lost || gl.isContextLost()) return;
      const [cy, sy, cx, sx] = [Math.cos(s.rotY), Math.sin(s.rotY), Math.cos(s.rotX), Math.sin(s.rotX)];
      // Column-major rows of view.ts: x1 = x cy + z sy; y2 = x sx sy + y cx - z sx cy; z' = -x cx sy + y sx + z cx cy.
      rot.set([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);

      if (changed(s.lit, lastLit)) {
        for (let i = 0; i < n; i++) pointLit.fill(s.lit[i], i * 4, i * 4 + 4);
        gl.bindBuffer(gl.ARRAY_BUFFER, pointLitBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pointLit);
        lastLit = s.lit.slice();
      }
      if (changed(s.linkLit, lastLinkLit)) {
        for (let e = 0; e < E; e++) linkLit.fill(s.linkLit[e], e * 4, e * 4 + 4);
        gl.bindBuffer(gl.ARRAY_BUFFER, linkLitBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, linkLit);
        lastLinkLit = s.linkLit.slice();
      }
      const pulses = s.pulses.length ? writePulses(s) : 0;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      if (pal.blend === "add") gl.blendFunc(gl.ONE, gl.ONE);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // Links, then pulse trails.
      gl.useProgram(line.p);
      setCommon(line, s);
      gl.uniform1f(line.u.uLinkA, pal.linkAlpha);
      gl.uniform1f(line.u.uHalfW, LINE_HW);
      disableAll();
      bindLayout(line, LINE, linkBuf, linkLitBuf);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
      gl.drawElements(gl.TRIANGLES, E * 6, gl.UNSIGNED_SHORT, 0);
      if (pulses) {
        gl.uniform1f(line.u.uLinkA, pal.pulseAlpha * 0.8);
        gl.uniform1f(line.u.uHalfW, LINE_HW * 1.1);
        disableAll();
        bindLayout(line, LINE, pulseLineBuf, pulseLitBuf);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
        gl.drawElements(gl.TRIANGLES, pulses * 6, gl.UNSIGNED_SHORT, 0);
      }

      // Points, then pulse heads.
      gl.useProgram(sprite.p);
      setCommon(sprite, s);
      gl.uniform1f(sprite.u.uSigma, s.sigma);
      gl.uniform1f(sprite.u.uCoreR, s.core);
      gl.uniform1f(sprite.u.uCoreA, pal.coreAlpha);
      gl.uniform1f(sprite.u.uHaloA, pal.haloAlpha);
      gl.uniform1f(sprite.u.uBloomA, pal.bloomAlpha);
      disableAll();
      bindLayout(sprite, SPRITE, pointBuf, pointLitBuf);
      if (pal.blend === "over") {
        sortBackToFront(s);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sortedBuf);
      } else gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
      if (pulses) {
        gl.uniform1f(sprite.u.uHaloA, pal.haloAlpha * 1.3);
        disableAll();
        bindLayout(sprite, SPRITE, pulseSpriteBuf, pulseLitBuf);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
        gl.drawElements(gl.TRIANGLES, pulses * 6, gl.UNSIGNED_SHORT, 0);
      }

      // Dim boxes (phones: the emphasised words), over the finished field.
      if (s.dim.length && s.dimKeep < 1) {
        gl.useProgram(dim.p);
        gl.uniform2f(dim.u.uView, size.w, size.h);
        for (let i = 0; i < DIM_BOXES * 4; i++) dimBoxes[i] = s.dim[i] ?? -9000;
        gl.uniform4fv(dim.u["uDim[0]"], dimBoxes);
        gl.uniform1f(dim.u.uDimKeep, s.dimKeep);
        gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
        disableAll();
        const at = dim.attr("aP");
        gl.bindBuffer(gl.ARRAY_BUFFER, dimQuad);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 8, 0);
        gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
      }
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

/** Whether a WebGL context can be made at all (a cheap probe, released at once). */
export function hasWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export type { RGB };
