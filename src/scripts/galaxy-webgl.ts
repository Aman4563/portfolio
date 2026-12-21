// three.js renderer for the galaxy: one THREE.Points with a small round-point shader.
// Loaded with a dynamic import() after the page has loaded, so three.js never blocks first paint.
import {
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  PerspectiveCamera,
  Points,
  Raycaster,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from "three";
import { FOV, cameraDistance, pointPx, radiusOf, type Renderer } from "./galaxy-scene.ts";

const vertexShader = /* glsl */ `
attribute vec3 aColor;
attribute float aIndex;
uniform float uSize;
uniform float uDpr;
uniform float uHover;
uniform float uCamZ;
uniform float uRadius;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float hovered = 1.0 - step(0.5, abs(aIndex - uHover));
  // Depth cue: near points are opaque, far ones fade.
  float far = clamp((-mv.z - (uCamZ - uRadius)) / (2.0 * uRadius), 0.0, 1.0);
  vAlpha = max(mix(1.0, 0.4, far), hovered);
  vColor = mix(aColor, vec3(1.0), hovered * 0.3);
  gl_PointSize = uSize * uDpr * (uCamZ / -mv.z) * (1.0 + hovered);
}`;

const fragmentShader = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.36, d));
}`;

/** Returns null when a WebGL context cannot be created, so the caller falls back to 2D. */
export function createWebGLRenderer(xyz: Float32Array, rgb: Float32Array): Renderer | null {
  const canvas = document.createElement("canvas");
  let gl: WebGLRenderer;
  try {
    gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  gl.setClearColor(0x000000, 0);

  const n = xyz.length / 3;
  const radius = radiusOf(xyz);
  const camZ = cameraDistance(radius);
  const camera = new PerspectiveCamera(FOV, 1, 0.1, camZ * 3);
  camera.position.set(0, 0, camZ);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(xyz, 3));
  const colors = new BufferAttribute(new Float32Array(rgb), 3);
  geometry.setAttribute("aColor", colors);
  geometry.setAttribute("aIndex", new BufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));

  const uniforms = {
    uSize: { value: pointPx(400) },
    uDpr: { value: 1 },
    uHover: { value: -1 },
    uCamZ: { value: camZ },
    uRadius: { value: radius },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
  });
  const points = new Points(geometry, material);
  const scene = new Scene();
  scene.add(points);

  const raycaster = new Raycaster();
  const ndc = new Vector2();
  let size = { w: 1, h: 1 };

  return {
    canvas,
    resize(w, h, dpr) {
      size = { w, h };
      gl.setPixelRatio(dpr);
      gl.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      uniforms.uDpr.value = dpr;
      uniforms.uSize.value = pointPx(h);
      // Pick within about 9 CSS px of a point's centre, whatever the canvas size.
      const unitsPerPx = (2 * camZ * Math.tan(((FOV / 2) * Math.PI) / 180)) / h;
      raycaster.params.Points = { threshold: 9 * unitsPerPx };
    },
    render({ rotX, rotY, hover }) {
      points.rotation.set(rotX, rotY, 0);
      uniforms.uHover.value = hover;
      gl.render(scene, camera);
    },
    pick(x, y) {
      ndc.set((x / size.w) * 2 - 1, -(y / size.h) * 2 + 1);
      points.updateMatrixWorld();
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(points);
      let best = -1;
      let bestRay = Infinity;
      for (const h of hits)
        if (h.index !== undefined && (h.distanceToRay ?? 0) < bestRay - 1e-9) {
          best = h.index;
          bestRay = h.distanceToRay ?? 0;
        }
      return best;
    },
    setColors(next) {
      (colors.array as Float32Array).set(next);
      colors.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
