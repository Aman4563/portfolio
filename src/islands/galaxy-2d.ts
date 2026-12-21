// 2D canvas fallback for browsers without WebGL: the same points, camera and rotation, drawn back to front.
import { FOV, cameraDistance, pointPx, radiusOf, type Renderer } from "./galaxy-scene.ts";

export function create2DRenderer(xyz: Float32Array, rgb: Float32Array): Renderer {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const n = xyz.length / 3;
  const radius = radiusOf(xyz);
  const camZ = cameraDistance(radius);
  const f = 1 / Math.tan(((FOV / 2) * Math.PI) / 180);
  let fill: string[] = [];
  let size = { w: 1, h: 1, dpr: 1 };
  // Last projection, for picking: screen x, y, radius and depth per point.
  const sx = new Float32Array(n);
  const sy = new Float32Array(n);
  const sr = new Float32Array(n);
  const depth = new Float32Array(n);
  const order = Array.from({ length: n }, (_, i) => i);

  const setColors = (c: Float32Array) => {
    fill = Array.from({ length: n }, (_, i) =>
      `rgb(${Math.round(c[i * 3] * 255)} ${Math.round(c[i * 3 + 1] * 255)} ${Math.round(c[i * 3 + 2] * 255)})`,
    );
  };
  setColors(rgb);

  return {
    canvas,
    resize(w, h, dpr) {
      size = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    },
    render({ rotX, rotY, hover }) {
      const { w, h, dpr } = size;
      const [cy, sy_, cx, sx_] = [Math.cos(rotY), Math.sin(rotY), Math.cos(rotX), Math.sin(rotX)];
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]];
        // Euler XYZ as in three.js: rotate about Y, then about X.
        const x1 = x * cy + z * sy_;
        const z1 = -x * sy_ + z * cy;
        const y2 = y * cx - z1 * sx_;
        const z2 = y * sx_ + z1 * cx;
        const d = camZ - z2;
        depth[i] = d;
        sx[i] = ((x1 * f) / (w / h) / d + 1) * 0.5 * w;
        sy[i] = (1 - (y2 * f) / d) * 0.5 * h;
        sr[i] = ((pointPx(h) * camZ) / d / 2) * (i === hover ? 2 : 1);
      }
      order.sort((a, b) => depth[b] - depth[a]);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const i of order) {
        const far = Math.min(1, Math.max(0, (depth[i] - (camZ - radius)) / (2 * radius)));
        ctx.globalAlpha = i === hover ? 1 : 1 - 0.6 * far;
        ctx.fillStyle = fill[i];
        ctx.beginPath();
        ctx.arc(sx[i], sy[i], sr[i], 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    pick(x, y) {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.hypot(sx[i] - x, sy[i] - y);
        if (d <= Math.max(sr[i], 3) + 4 && d < bestD) {
          best = i;
          bestD = d;
        }
      }
      return best;
    },
    setColors,
    dispose() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
