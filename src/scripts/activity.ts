// GitHub activity as blocks, by week or by day, for any year. Heights are to scale and dates are never moved.
import { byMonth, addDays, periodKeys, type Snapshot } from "../lib/snapshot.ts";
import { MONTHS, chartNote, longDate, monthLabel, onlyTotal, periodLabel, periodTotals, shortDate, thousands } from "../lib/format.ts";
import { all, fit, flat, one, onWidth } from "./env.ts";
import { github, onNumbers } from "./live.ts";
import { again, during, loop } from "./view.ts";

/** One day, or one week when days are grouped. */
export interface Block {
  from: string;
  to: string;
  n: number;
  week: number;
  /** Monday is 0. Weeks sit on row 0. */
  row: number;
  /** Fixes merged into other projects in this block. */
  fixes: number;
}
export function blocks(s: Snapshot, key: string, by: "week" | "day"): Block[] {
  const p = s.act[key];
  const offset = (new Date(p.from).getUTCDay() + 6) % 7;
  const days: Block[] = p.n.map((n, i) => {
    const day = addDays(p.from, i);
    return { from: day, to: day, n, week: Math.floor((i + offset) / 7), row: (i + offset) % 7, fixes: 0 };
  });
  let out = days;
  if (by === "week") {
    out = [];
    for (const d of days) {
      const w = out.at(-1);
      if (w?.week === d.week) {
        w.n += d.n;
        w.to = d.to;
      } else out.push({ ...d, row: 0 });
    }
  }
  for (const b of out) b.fixes = s.merged.filter((m) => m.d >= b.from && m.d <= b.to).length;
  return out;
}

type Point = [number, number];
type Colour = [number, number, number];
const mix = (a: Colour, b: Colour, t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t))})`;
const FINISHED = 1e12; // a time by which every block has grown

export function activity(root: HTMLElement) {
  const c = one<HTMLCanvasElement>(root, "canvas");
  const g = c.getContext("2d")!;
  const tip = one(root, ".tip");
  let key = "recent";
  let by: "week" | "day" = "week";
  let list: (Block & { x: number; y: number })[] = [];
  let hot: (typeof list)[number];
  let max = 1;
  let cols = 1;
  let born = -1e9;
  let W = 0;
  let H = 0;
  // The slab's geometry: unit, slope of the front edge, depth of a row, and where the first block stands.
  let unit = 0;
  let slope = 0;
  let depth = 0;
  let x0 = 0;
  let y0 = 0;
  let rows = 1;

  /** One button for each period in the data: a new year, or a file without an old one, needs no change here. */
  function periods(s: Snapshot) {
    const box = one(root, ".rgx");
    const keys = periodKeys(s);
    const blank = one(box, "button");
    const old = all(box, "button");
    if (keys.join() !== old.map((b) => b.dataset.k).join())
      box.replaceChildren(
        ...keys.map((k) => {
          const b = old.find((x) => x.dataset.k === k) ?? (blank.cloneNode() as HTMLElement);
          b.dataset.k = k;
          return b;
        }),
      );
    for (const b of all(box, "button")) b.textContent = periodLabel(b.dataset.k!, s.act[b.dataset.k!]);
  }
  function load() {
    const s = github();
    if (!s.act[key]) key = "recent";
    periods(s);
    const p = s.act[key];
    list = blocks(s, key, by).map((b) => ({ ...b, x: 0, y: 0 }));
    cols = list.at(-1)!.week + 1;
    max = Math.max(1, ...list.map((b) => b.n));
    hot = list.reduce((a, b) => (b.n > a.n ? b : a));
    all(root, ".yr > div").forEach((e, i) => {
      const [n, text] = periodTotals(key, p)[i];
      one(e, "b").textContent = thousands(n);
      one(e, "span").textContent = text;
      e.hidden = i > 0 && onlyTotal(p);
    });
    one(root, "[data-kinds]").hidden = !onlyTotal(p);
    one(root, "[data-note]").textContent = chartNote(s.at, by, list.some((b) => b.fixes > 0));
    all(root, "[data-k]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === key)));
    all(root, "[data-b]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.b === by)));
    one(root, ".vh tbody").replaceChildren(
      ...byMonth(p).map(([m, n]) => {
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        const td = document.createElement("td");
        th.scope = "row";
        th.textContent = monthLabel(m);
        td.textContent = String(n);
        tr.append(th, td);
        return tr;
      }),
    );
    c.setAttribute("aria-label", `${thousands(p.total)} contributions, ${periodLabel(key, p).toLowerCase()}.${hot.n ? ` The busiest ${by === "week" ? "week began" : "day was"} ${longDate(hot.from)} with ${thousands(hot.n)}. Use the arrow keys to step through.` : ""}`);
  }

  const at = (week: number, row: number): Point => [x0 + week * unit - row * depth * 0.62, y0 + week * unit * slope + row * depth * 0.42];
  function size() {
    if (!c.clientWidth) return;
    c.style.height = `${c.clientWidth < 700 ? 280 : 440}px`;
    [W, H] = fit(c, g);
    const week = by === "week";
    rows = week ? 1 : 7;
    slope = cols > 30 ? 0.05 : 0.1;
    const d = week ? Math.min(46, W * 0.07) : 0;
    unit = Math.min(week ? 78 : 46, (W - 8 - d * 0.62) / (cols + (week ? 0.4 : rows * 0.62)));
    depth = week ? d : unit;
    x0 = (W - (cols * unit + rows * depth * 0.62)) / 2 + rows * depth * 0.62;
    y0 = H - 30 - cols * unit * slope - rows * depth * 0.42;
  }

  const poly = (points: Point[], fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  function draw(now: number) {
    if (!W) return;
    g.clearRect(0, 0, W, H);
    const age = now - born;
    const side = 0.8;
    const sweep = flat ? -9 : (((age - 2600) / 4200) % 1.6) * (cols + 8) - 4;
    for (const b of list) {
      const e = flat ? 1 : Math.min(1, Math.max(0, (age - b.week * Math.min(40, 900 / cols) - b.row * 14) / 800));
      const grown = 1 - (1 - e) ** 3;
      const back = at(b.week, b.row);
      const right = at(b.week + side, b.row);
      const front = at(b.week + side, b.row + side);
      const left = at(b.week, b.row + side);
      b.x = (back[0] + front[0]) / 2;
      b.y = (back[1] + front[1]) / 2;
      if (!b.n) {
        poly([back, right, front, left], "#8FAEFF22");
        continue;
      }
      const h = Math.max(2, (b.n / max) * (y0 - 34) * grown);
      const glow = age > 2600 ? Math.max(0, 1 - Math.abs(b.week - sweep) / 2.2) * 0.45 : 0;
      const v = Math.min(1, 0.25 + Math.sqrt(b.n / max) * 0.75 + glow);
      const up = (p: Point): Point => [p[0], p[1] - h];
      const on = b === hot;
      b.y -= h;
      poly([left, front, up(front), up(left)], mix(on ? [90, 130, 255] : [34, 68, 176], on ? [150, 180, 255] : [66, 112, 246], v));
      poly([right, front, up(front), up(right)], mix([22, 46, 126], on ? [70, 110, 235] : [40, 78, 200], v));
      poly([up(back), up(right), up(front), up(left)], on ? "#fff" : mix([92, 132, 246], [214, 226, 255], v));
      if (b.fixes && grown === 1) {
        const y = b.y - 16 - (flat ? 0 : Math.sin(now / 420) * 3);
        poly([[b.x, y - 8], [b.x + 8, y], [b.x, y + 8], [b.x - 8, y]], "#FF6A3D");
      }
    }

    g.font = `500 ${W < 700 ? 12 : 15}px "Hanken Grotesk"`;
    g.fillStyle = "#B4C3EC";
    let month = -1;
    let lastX = -99;
    for (const b of list) {
      if (b.row !== (by === "week" ? 0 : 6) && b !== list[0]) continue;
      const m = Number(b.to.slice(5, 7)) - 1;
      if (m === month) continue;
      month = m;
      const p = at(b.week, rows);
      if (p[0] - lastX <= (W < 700 ? 36 : 44) || p[0] >= W - 28) continue;
      g.fillText(MONTHS[m].slice(0, 3), Math.max(0, p[0]), Math.min(H - 4, p[1] + 18));
      lastX = p[0];
    }
    if (age > 1500) label();
    else tip.style.opacity = "0";
  }
  let labelled = "";
  function label() {
    // The first days of a year can be empty.
    if (!hot.n) {
      tip.style.opacity = "0";
      return;
    }
    const when = hot.from === hot.to ? `on ${shortDate(hot.from)}` : `from ${shortDate(hot.from)} to ${shortDate(hot.to)}`;
    const fixes = hot.fixes ? `${hot.fixes} ${hot.fixes > 1 ? "fixes" : "fix"} merged upstream` : "";
    const text = `${hot.n} ${when} ${fixes}`;
    if (text !== labelled) {
      labelled = text; // only a new block is announced, not every frame
      const n = document.createElement("b");
      n.textContent = thousands(hot.n);
      tip.replaceChildren(n, ` ${when}`, ...(fixes ? [document.createElement("br"), fixes] : []));
    }
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, hot.x - tip.offsetWidth / 2))}px`;
    tip.style.top = `${Math.max(0, hot.y - tip.offsetHeight - (hot.fixes ? 30 : 12))}px`;
    tip.style.opacity = "1";
  }
  const settle = () => {
    if (flat) draw(FINISHED);
  };

  const pick = (e: PointerEvent) => {
    const box = c.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    let best = 160;
    for (const b of list) {
      if (!b.n) continue;
      const far = Math.abs(b.x - x) * 2 + (y < b.y ? b.y - y : 0) * 0.4;
      if (far >= best) continue;
      best = far;
      hot = b;
    }
    settle();
  };
  c.addEventListener("pointermove", pick);
  c.addEventListener("pointerdown", pick);
  c.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const filled = list.filter((b) => b.n);
    if (!filled.length) return;
    hot = filled[(filled.indexOf(hot) + step + filled.length) % filled.length];
    settle();
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-k],[data-b]");
    if (!b) return;
    if (b.dataset.k) key = b.dataset.k;
    else by = b.dataset.b as "week" | "day";
    load();
    size();
    born = performance.now() - 100;
    settle();
  });
  onNumbers(() => {
    load();
    size();
    settle();
  });
  onWidth(() => {
    size();
    settle();
  });

  load();
  size();
  void document.fonts.ready.then(() => {
    if (flat) return settle();
    again(c, () => (born = performance.now()));
    const l = loop(draw);
    during(c, l.start, l.stop, 0);
  });
}
