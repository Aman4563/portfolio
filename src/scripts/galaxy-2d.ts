// 2D canvas fallback for browsers without WebGL: the same points, camera and rotation, drawn back to front.
import { cameraDistance, pointPx, projectPoint, radiusOf, type Renderer } from "./galaxy-scene.ts";

export function create2DRenderer(xyz: Float32Array, rgb: Float32Array): Renderer {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const n = xyz.length / 3;
  const radius = radiusOf(xyz);
  const camZ = cameraDistance(radius);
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
      for (let i = 0; i < n; i++) {
        const s = projectPoint(xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2], rotX, rotY, camZ, w, h);
        depth[i] = s.depth;
        sx[i] = s.x;
        sy[i] = s.y;
        // 0.88: the WebGL shader feathers its edge, so its visible disc is a little smaller than the point size.
        sr[i] = ((pointPx(h) * camZ) / s.depth / 2) * 0.88 * (i === hover ? 2 : 1);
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
