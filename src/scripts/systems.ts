// "How it works": a project's steps as a moving line of blocks. Every step and every fault describes what the
// repository really does (content/projects.json).
import file from "../../content/projects.json";
import { all, flat, one } from "./env.ts";

const BLUE = "#6E93FF";
const ORANGE = "#FF6A3D";
type Point = [number, number];

export function systems(root: HTMLElement, id: string) {
  const { steps, faults } = file.projects.find((p) => p.id === id)!;
  const svg = one<SVGSVGElement>(root, "svg");
  const log = one(root, ".log");
  let chosen = 0;
  let small = false;
  let at: Point[] = [];
  let parcels: number[] = []; // how far along the line each one is, in steps
  let bad: { fault: (typeof faults)[number]; s: number; fallen: number } | null = null;
  let frame = 0;
  let last = 0;
  let seen = false;
  let spawn = 0;

  function lay() {
    small = innerWidth < 860;
    const n = steps.length;
    at = steps.map((_, i) => (small ? [i % 2 ? 262 : 98, 84 + i * 122] : [640 + (i - (n - 1) / 2) * (n > 6 ? 172 : 196), i % 2 ? 268 : 166]));
    svg.setAttribute("viewBox", small ? `0 0 360 ${n * 122 + 62}` : "0 0 1280 440");
  }
  const block = ([x, y]: Point, i: number) => {
    const w = small ? 52 : 66;
    const h = w * 0.52;
    const t = small ? 26 : 34;
    const top = (k: number) => `M${x} ${y - h * k}L${x + w * k} ${y}L${x} ${y + h * k}L${x - w * k} ${y}Z`;
    return `<g class="nd" data-i="${i}" role="button" tabindex="0" aria-pressed="false" aria-label="${steps[i].name}: ${steps[i].line}"><radialGradient id="gl-${id}-${i}"><stop offset=".45"/><stop offset="1" stop-opacity="0"/></radialGradient><ellipse class="gl" fill="url(#gl-${id}-${i})" cx="${x}" cy="${y + t + 4}" rx="${w * 1.85}" ry="${h * 2.1}"/><path class="l" d="M${x - w} ${y}v${t}L${x} ${y + h + t}V${y + h}Z"/><path class="r" d="M${x + w} ${y}v${t}L${x} ${y + h + t}V${y + h}Z"/><path class="t" d="${top(1)}"/><path class="ti" d="${top(0.55)}"/></g>`;
  };
  const label = ([x, y]: Point, i: number) => {
    const { name, line } = steps[i];
    const text = (tx: number, ty: number, gap: number, anchor: string) =>
      `<text x="${tx}" y="${ty}" text-anchor="${anchor}" class="n1">${name}</text><text x="${tx}" y="${ty + gap}" text-anchor="${anchor}" class="n2">${line}</text>`;
    if (small) return i % 2 ? text(x - 66, y + 2, 20, "end") : text(x + 66, y + 2, 20, "start");
    return text(x, i % 2 ? y + 112 : y - 80, 23, "middle");
  };
  function paint() {
    const wires = at.slice(1).map((p, i) => `<path class="ln" d="M${at[i][0]} ${at[i][1] + 17}L${p[0]} ${p[1] + 17}"/>`);
    svg.innerHTML = `${wires.join("")}${at.map(block).join("")}<g aria-hidden="true">${at.map(label).join("")}</g><g class="pk"></g>`;
  }
  function choose(i: number) {
    chosen = i;
    const { name, what, why, price } = steps[i];
    one(root, ".insp").innerHTML = `<h3>${name}</h3><p>${what}</p> <p><b>Why.</b> ${why}</p>${price ? `<p><b>The price.</b> ${price}</p>` : ""}`;
    all<SVGElement>(svg, ".nd").forEach((g, n) => {
      g.classList.toggle("on", n === i);
      g.setAttribute("aria-pressed", String(n === i));
    });
  }

  const along = (s: number): Point => {
    const i = Math.min(at.length - 2, Math.floor(s));
    const f = s - i;
    const [a, b] = [at[i], at[i + 1]];
    const lift = Math.sin(Math.min(1, Math.abs(f - 0.5) * 2) * 1.57) * 22;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + 8 - lift];
  };
  function draw() {
    let o = "";
    for (const s of parcels) {
      const [x, y] = along(s);
      o += `<circle cx="${x}" cy="${y}" r="${small ? 5 : 6}" fill="#fff"/><circle cx="${x}" cy="${y}" r="${small ? 10 : 12}" fill="${BLUE}" fill-opacity=".28"/>`;
    }
    if (bad && bad.fallen < 1.1) {
      const [x, y] = along(bad.s);
      const d = bad.fallen;
      const p = `cx="${x + d * 36}" cy="${y + d * d * 210}" fill="${ORANGE}"`;
      o += `<circle ${p} r="20" fill-opacity="${0.3 * (1 - d / 1.1)}"/><circle ${p} r="${small ? 8 : 10}" fill-opacity="${1 - d / 1.1}"/>`;
    }
    one(svg, ".pk").innerHTML = o;
  }
  const say = (text: string, look = "") => {
    const li = document.createElement("li");
    li.textContent = text;
    li.className = look;
    log.replaceChildren(li);
  };
  function send(i: number) {
    const fault = faults[i];
    bad = { fault, s: fault.from, fallen: 0 };
    choose(fault.from);
    say(fault.start, "bad");
    all(root, ".faults button").forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
    if (flat) {
      bad.s = fault.to;
      stop();
      draw();
    } else if (fault.from === fault.to) bad.s -= 0.75; // it starts a little earlier, so there is something to see
    kick();
  }
  function stop() {
    const { to, end } = bad!.fault;
    say(end, "ok");
    choose(to);
    bad!.fallen = 0.001;
    const node = all<SVGElement>(svg, ".nd")[to];
    node.classList.add("hit");
    if (!flat) setTimeout(() => node.classList.remove("hit"), 2200);
  }
  function tick(t: number) {
    frame = 0;
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    spawn -= dt;
    if (spawn < 0) {
      spawn = 1.25;
      parcels.push(0);
    }
    parcels = parcels.map((s) => s + dt * 0.62).filter((s) => s < steps.length - 1);
    if (bad?.fallen) {
      bad.fallen += dt * 1.1;
      if (bad.fallen > 1.1) bad = null;
    } else if (bad) {
      const before = Math.floor(bad.s);
      bad.s += dt * 0.85;
      const now = Math.floor(bad.s);
      if (now > before && bad.s < bad.fault.to) say(`${steps[now].name}: passes through.`);
      if (bad.s >= bad.fault.to) {
        bad.s = bad.fault.to;
        stop();
      }
    }
    draw();
    kick();
  }
  const kick = () => {
    if (!frame && seen && !document.hidden && !flat) frame = requestAnimationFrame(tick);
  };

  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-i],[data-f]");
    if (!b) return;
    if (b.dataset.f) send(Number(b.dataset.f));
    else choose(Number(b.dataset.i));
  });
  svg.addEventListener("keydown", (e) => {
    const i = (e.target as SVGElement).dataset.i;
    if (i === undefined || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    choose(Number(i));
  });
  lay();
  paint();
  parcels = Array.from({ length: (steps.length - 1) * (flat ? 2 : 1) }, (_, k) => (flat ? k / 2 + 0.25 : k + 0.5));
  draw();
  choose(0);
  new IntersectionObserver((e) => {
    seen = e.at(-1)!.isIntersecting;
    kick();
  }).observe(svg);
  document.addEventListener("visibilitychange", kick);
  addEventListener("resize", () => {
    if (innerWidth < 860 === small) return;
    lay();
    paint();
    draw();
    choose(chosen);
  });
}
