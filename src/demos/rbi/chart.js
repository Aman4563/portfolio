// The timeline picture and the loop that moves it.
import { HI, LO, NAME, esc, iso, num, span, statusOn } from "./engine.js";

/* ---- the picture ---- */
let uid = 0;
function chart(host, rows, { mini } = {}) {
  const id = "rb" + uid++;
  let W = 0,
    mob,
    RH,
    X0,
    X1,
    TOP,
    drop,
    on = LO,
    sel = null,
    topic = null,
    H = 0,
    cut = null;
  host.innerHTML = '<svg aria-hidden="true"></svg>';
  const svg = host.firstChild,
    x = (n) => X0 + ((X1 - X0) * (n - LO)) / (HI - LO);
  const Y = (i) => TOP + i * RH,
    by = (i) => Y(i) + (mob ? (mini ? 24 : 18) : RH / 2 - (mini ? 11 : 8)),
    bh = () => (mini ? (mob ? 15 : 22) : mob ? 9 : 16);
  function lay() {
    W = host.clientWidth;
    if (!W) return;
    mob = W < 640;
    RH = mini ? (mob ? 48 : 60) : mob ? 29 : W < 1000 && innerWidth > 860 ? 23 : 26;
    TOP = mini ? 32 : mob ? 46 : 48;
    X0 = mob ? 2 : mini ? 262 : 260;
    X1 = W - (mob ? 4 : mini ? 14 : 136);
    H = TOP + rows.length * RH + (mini ? 6 : 4);
    svg.classList.toggle("r-mb", mob);
    svg.setAttribute("width", W);
    svg.setAttribute("height", H);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    build();
  }
  const ty = (i) => (mob ? Y(i) + (mini ? 17 : 14) : Y(i) + RH / 2 + 5.5),
    name = (r) =>
      W < 300
        ? r.short
            .replace("Digital lending", "Lending")
            .replace("Loan loss", "Loan")
            .replace("Credit card", "Card")
            .replace("Non-bank credit", "Non-bank")
            .replace("Non-bank fraud", "Fraud")
            .replace("Prepaid wallet", "Wallet")
        : r.short;
  function build() {
    if (!W) return;
    const yrs = [];
    for (let y = 2020; y <= 2026; y += X1 - X0 < 420 ? 2 : 1) yrs.push(y);
    let o = `<defs><pattern id="${id}h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff"/><rect width="2.6" height="7" fill="#6C7A99"/></pattern><clipPath id="${id}c"><rect x="0" y="0" width="0" height="${H}"/></clipPath><marker id="${id}a" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#0D1B3E"/></marker></defs>`;
    o += yrs
      .map((y) => {
        const v = x(num(y + "-01-01"));
        return `<path d="M${v} ${TOP - 6}V${H}" stroke="#C3D0EE"/>${mini || !mob || y < 2026 ? `<text x="${v + (mini || mob ? 4 : 5)}" y="${mini ? TOP - 12 : 14}" class="r-yr">${y}</text>` : ""}`;
      })
      .join("");
    o += rows
      .map((r, i) => {
        const S = span(r, drop);
        return `<g class="r-rw" data-r="${i}"><rect class="r-hl" x="0" y="${Y(i)}" width="${W}" height="${RH}" rx="7"/><g class="r-gh">${S.map((s) => `<rect x="${x(s.a)}" y="${by(i)}" width="${Math.max(2, x(s.b) - x(s.a))}" height="${bh()}" rx="3"/>`).join("")}</g><g class="r-br" clip-path="url(#${id}c)">${S.map((s) => `<rect class="r-${s.s}" x="${x(s.a)}" y="${by(i)}" width="${Math.max(2, x(s.b) - x(s.a))}" height="${bh()}" rx="3" ${s.s === "unknown" ? `fill="url(#${id}h)"` : ""}/>`).join("")}</g><path class="r-cap"/></g>`;
      })
      .join("");
    const L = [];
    rows.forEach((r, i) =>
      r.edges.forEach((e) => {
        const j = rows.findIndex((q) => q.id === e.src);
        if (j < 0 || !e.eff) return;
        const v = x(num(e.eff)),
          a = by(i) + bh() / 2,
          b = by(j) + bh() / 2,
          k = Math.min(26, 10 + Math.abs(j - i) * 8);
        L.push(
          `<path class="r-lk1" data-e="${e.id}" data-t="${r.topic}" data-n="${num(e.eff)}" d="M${v} ${a}C${v + k} ${a} ${v + k} ${b} ${v + 3} ${b}" marker-end="url(#${id}a)"/>`,
        );
      }),
    );
    const nt = rows
      .map((r, i) => [r, i])
      .filter(([r]) => r.edges.some((e) => e.src === "rbi:nt:13170" && !drop?.has(e.id) && statusOn(r, e.eff, drop).by === e));
    if (nt.length) {
      const e = nt[0][0].edges.find((e) => e.src === "rbi:nt:13170"),
        v = x(num(e.eff));
      L.push(
        `<g class="r-nt" data-n="${num(e.eff)}"><path d="M${v} ${TOP - 4}V${by(nt.at(-1)[1]) + bh()}"/>${nt.map(([, i]) => `<circle cx="${v}" cy="${by(i) + bh() / 2}" r="5"/>`).join("")}</g>`,
      );
    }
    const T = rows
      .map(
        (r, i) =>
          `<g class="r-rt"><text class="r-lb" x="${mob ? 4 : 10}" y="${ty(i)}">${esc(name(r))}</text>${mini ? "" : `<text class="r-sx" x="${W - (mob ? 4 : 8)}" y="${ty(i)}" text-anchor="end"></text>`}</g>`,
      )
      .join("");
    // Order matters: bars, then lines, then text with a solid edge, so that no line ever runs through a word.
    o += `<g>${L.join("")}<g class="r-now"><path d="M0 ${mini ? TOP - 4 : TOP - 18}V${H}"/></g></g>${T}`;
    svg.innerHTML = o;
    draw();
  }
  function draw() {
    if (!W) return;
    const v = x(on),
      d = iso(on),
      tx = svg.querySelectorAll(".r-rt");
    svg.querySelector("clipPath rect").setAttribute("width", Math.max(0, v));
    svg.querySelector(".r-now").setAttribute("transform", `translate(${v} 0)`);
    svg.querySelectorAll(".r-rw").forEach((g, i) => {
      const r = rows[i],
        s = statusOn(r, d, drop),
        end = s.by && s.status !== "unknown" && !s.undated;
      const k = `r-${s.status}${end ? " r-end" : ""}${sel === r ? " r-on" : ""}${topic ? (topic !== r.topic ? " r-dim" : " r-foc") : ""}${cut && s.status === "in_force" && statusOn(r, d).by?.id === cut ? " r-np" : ""}`;
      g.setAttribute("class", "r-rw " + k);
      tx[i].setAttribute("class", "r-rt " + k);
      const c = g.querySelector(".r-cap");
      if (end) {
        const e = x(num(s.since));
        c.setAttribute("d", `M${e} ${by(i) - (mob ? 0 : 3)}v${bh() + (mob ? 0 : 6)}`);
      } else c.removeAttribute("d");
      const t = tx[i].querySelector(".r-sx");
      if (t)
        t.textContent =
          cut && statusOn(r, d).by?.id === cut && s.status === "in_force"
            ? "No proof"
            : mob && s.status === "not_yet_effective"
              ? "Not yet"
              : NAME[s.status];
    });
    svg.querySelectorAll(".r-lk1").forEach((l) => {
      const c = cut === l.dataset.e;
      l.classList.toggle("r-in", +l.dataset.n <= on);
      l.classList.toggle("r-cut", c);
      l.classList.toggle("r-far", !!topic && l.dataset.t !== topic);
    });
    const nt = svg.querySelector(".r-nt");
    nt?.classList.toggle("r-in", +nt.dataset.n <= on);
  }
  lay();
  return {
    lay,
    draw,
    x,
    at: (px) => Math.round(Math.min(HI, Math.max(LO, LO + ((px - X0) / (X1 - X0)) * (HI - LO)))),
    row: (py) => Math.floor((py - TOP) / RH),
    box: () => ({ X0, X1, TOP, RH, H, mob, W }),
    set(o) {
      if ("on" in o) on = o.on;
      if ("sel" in o) sel = o.sel;
      if ("topic" in o) topic = o.topic;
      if ("drop" in o) {
        drop = o.drop;
        cut = o.cut || null;
        build();
      } else draw();
    },
  };
}

/* pause when off screen or hidden */
function loop(el, step) {
  let raf = 0,
    vis = false,
    last = 0,
    go = false;
  const kick = () => {
      if (go && vis && !document.hidden && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(f);
      }
    },
    f = (t) => {
      raf = 0;
      if (!go || !vis || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      step(dt);
      if (go) raf = requestAnimationFrame(f);
    };
  new IntersectionObserver((e) => {
    vis = e.at(-1).isIntersecting;
    kick();
  }).observe(el);
  document.addEventListener("visibilitychange", kick);
  return {
    start() {
      go = true;
      kick();
    },
    stop() {
      go = false;
      cancelAnimationFrame(raf);
      raf = 0;
    },
    get on() {
      return go;
    },
  };
}

export { chart, loop };
