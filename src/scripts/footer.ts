// The name is made of dots. They scatter around the pointer and settle back.
import { byId, fit, flat, onWidth } from "./env.ts";
import { during } from "./view.ts";

const FONT = '"Hanken Grotesk"';
interface Dot {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  r: number;
  c: string;
}

export function footer() {
  const c = byId<HTMLCanvasElement>("sig");
  const g = c.getContext("2d")!;
  const name = c.getAttribute("aria-label")!;
  let W = 0;
  let H = 0;
  let dots: Dot[] = [];
  let frame = 0;
  let seen = false;
  let pointer = [-999, -999];
  let wave = -1e4;
  let waved = 0;

  function size() {
    dots = [];
    [W, H] = fit(c, g);
    if (!W || !H) return;
    // Draw the name once, off screen, and put a dot wherever there is ink.
    const o = document.createElement("canvas");
    o.width = W;
    o.height = H;
    const q = o.getContext("2d", { willReadFrequently: true })!;
    const lines = W < 700 ? name.split(" ") : [name];
    let px = 300;
    q.font = `800 ${px}px ${FONT}`;
    q.letterSpacing = "-8px";
    px *= (W * 0.985) / Math.max(...lines.map((l) => q.measureText(l).width));
    q.font = `800 ${px}px ${FONT}`;
    q.letterSpacing = `${-px * 0.027}px`;
    lines.forEach((l, i) => q.fillText(l, 0, px * 0.76 + i * px * 0.86));
    const ink = q.getImageData(0, 0, W, H).data;
    const gap = W < 700 ? 5 : W > 1100 ? 8.2 : 6.6;
    for (let y = gap / 2; y < H; y += gap)
      for (let x = gap / 2; x < W; x += gap) {
        if (ink[((y | 0) * W + (x | 0)) * 4 + 3] <= 120) continue;
        const s = Math.sin(dots.length * 127.1) * 43758.5453;
        const f = s - Math.floor(s);
        dots.push({ x: flat ? x : x + (f - 0.5) * 500, y: flat ? y : y - 300 - f * 400, tx: x, ty: y, vx: 0, vy: 0, r: gap * 0.385, c: f > 0.965 ? "#FF6A3D" : f > 0.6 ? "#8FAEFF" : "#fff" });
      }
  }
  function draw() {
    g.clearRect(0, 0, W, H);
    for (const k of ["#fff", "#8FAEFF", "#FF6A3D"]) {
      g.fillStyle = k;
      g.beginPath();
      for (const d of dots) {
        if (d.c !== k) continue;
        g.moveTo(d.x + d.r, d.y);
        g.arc(d.x, d.y, d.r, 0, 7);
      }
      g.fill();
    }
  }
  function step() {
    frame = 0;
    const now = performance.now();
    if (now - waved > 7000) {
      waved = now;
      wave = -200;
    }
    if (wave < W + 300) wave += W / 95;
    for (const d of dots) {
      const near = Math.abs(d.tx - wave);
      if (near < 90) d.vy -= (1 - near / 90) * 1.15;
      const dx = d.x - pointer[0];
      const dy = d.y - pointer[1];
      const q = dx * dx + dy * dy;
      if (q < 12000) {
        const f = (1 - q / 12000) * 2.6;
        const l = Math.sqrt(q) || 1;
        d.vx += (dx / l) * f;
        d.vy += (dy / l) * f;
      }
      d.vx = (d.vx + (d.tx - d.x) * 0.028) * 0.86;
      d.vy = (d.vy + (d.ty - d.y) * 0.028) * 0.86;
      d.x += d.vx;
      d.y += d.vy;
    }
    draw();
    if (seen) kick();
  }
  const kick = () => {
    frame ||= requestAnimationFrame(step);
  };

  void document.fonts.load(`800 100px ${FONT}`).then(() => {
    size();
    draw();
    onWidth(() => {
      size();
      if (flat) draw();
      else kick();
    });
    if (flat) return;
    during(
      c,
      () => {
        seen = true;
        kick();
      },
      () => (seen = false),
      0.25,
    );
    c.addEventListener("pointermove", (e) => {
      const b = c.getBoundingClientRect();
      pointer = [e.clientX - b.left, e.clientY - b.top];
      kick();
    });
    c.addEventListener("pointerleave", () => {
      pointer = [-999, -999];
      kick();
    });
  });
}
