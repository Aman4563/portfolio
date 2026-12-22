// Quiet dots behind "How I test AI systems". They take the shape of the step being read: repeated tries, a split, a climb.
import { fit, flat } from "./env.ts";
import { during, loop } from "./view.ts";

interface Dot {
  i: number;
  a: number;
  b: number;
  x: number;
  y: number;
}

export function ambient(wash: Element) {
  const c = document.createElement("canvas");
  c.className = "amb";
  c.setAttribute("aria-hidden", "true");
  wash.prepend(c);
  const g = c.getContext("2d")!;
  const dots: Dot[] = Array.from({ length: 130 }, (_, i) => ({ i, a: (i * 0.618) % 1, b: (i * 0.7548) % 1, x: -1, y: 0 }));
  let W = 0;
  let H = 0;
  let shape = 0;
  const edge = (u: number) => 0.36 * Math.min(1, u * 8, (1 - u) * 8); // fade in and out at the sides
  const place: ((d: Dot, t: number) => [x: number, y: number, alpha: number])[] = [
    (d, t) => [(W * ((d.i % 13) + 0.5)) / 13, (H * (Math.floor(d.i / 13) + 0.5)) / 10, 0.1 + 0.5 * Math.max(0, Math.sin(t * 1.1 + d.a * 40)) ** 6],
    (d, t) => {
      const u = (d.a + t * 0.035) % 1;
      const k = Math.min(1, Math.max(0, (u - 0.3) / 0.3));
      return [W * u, H * (0.5 + (d.i % 2 ? 1 : -1) * k * k * (3 - 2 * k) * 0.28) + (d.b - 0.5) * H * 0.16, edge(u)];
    },
    (d, t) => {
      const u = (d.a + t * 0.03) % 1;
      return [W * u, H * (0.88 - 0.7 / (1 + Math.exp(-9 * (u - 0.5)))) + (d.b - 0.5) * H * 0.2 * (1 - u * 0.7), edge(u)];
    },
  ];
  const draw = (t: number, k: number) => {
    if (!W) return; // not shown on narrow screens
    g.clearRect(0, 0, W, H);
    for (const d of dots) {
      const [x, y, a] = place[shape](d, t);
      if (d.x < 0 || Math.abs(x - d.x) > W * 0.6) {
        d.x = x;
        d.y = y;
      }
      d.x += (x - d.x) * k;
      d.y += (y - d.y) * k;
      g.globalAlpha = a * (d.x < W * 0.44 ? 0.3 : 1); // fainter behind the text
      g.fillStyle = d.i % 19 ? "#1F4FE0" : "#E4572E";
      g.beginPath();
      g.arc(d.x, d.y, 3 + d.b * 3.5, 0, 7);
      g.fill();
    }
  };
  const size = () => {
    [W, H] = fit(c, g);
    if (flat) draw(3, 1);
  };
  size();
  addEventListener("resize", size);
  if (!flat) {
    const l = loop((t) => draw(t / 1000, 0.06));
    during(wash, l.start, l.stop, 0);
  }
  return (step: number) => {
    shape = step;
    if (flat) draw(3, 1);
  };
}
