// The Overview loop: four example files, each asked one question.
import css from "./cha.css?inline";
import { style } from "../style.js";
import { prepare } from "./cha-server.js";
import { ask, open } from "./cha-engine.js";
import { FILES } from "./cha-data.js";
import { E, add, clock, drawChart, picture, pieces, plottable, shrink, writer } from "./shared.js";

export function mini(root, { flat } = {}) {
  style(css);
  root.textContent = "";
  const el = E("div", "mini" + (flat ? " still" : "")),
    C = clock(el, flat);
  el.classList.add("d-cha");
  root.append(el);
  el.setAttribute("role", "img");
  el.setAttribute(
    "aria-label",
    "Four example files go in one at a time. Each is asked a question, and the answer worked out from the file streams back.",
  );
  const L = FILES.filter((f) => f.mini),
    list = E("div", "mt"),
    tiles = L.map((f) => {
      const d = E("div"),
        i = E("i", f.id);
      add(d, i, E("span", "", f.label));
      add(list, d);
      return d;
    }),
    wire = E("div", "mw"),
    dot = E("i");
  add(wire, dot);
  const pan = E("div", "mp"),
    say = E("div", "ms", "Example files, answered by code");
  add(el, list, wire, pan, say);
  const get = async (f) => {
    if (f.draw) {
      const c = picture(),
        i = shrink(c, c.width, c.height);
      return { f, img: i, r: ask(open({ kind: "image", name: f.name, size: 0, type: f.type }, i), f.mini) };
    }
    const p = await prepare({ name: f.name, type: f.type, bytes: new TextEncoder().encode(f.text) });
    return { f, r: ask(open(p), f.mini) };
  };
  Promise.all(L.map(get)).then((A) => {
    const run = (k) => {
      const a = A[k];
      tiles.forEach((t, i) => t.classList.toggle("k-on", i === k));
      el.style.setProperty("--k", k);
      pan.textContent = "";
      const u = E("div", "mq");
      if (a.img) {
        a.img.thumb.setAttribute("aria-hidden", "true");
        add(u, a.img.thumb);
      }
      add(u, E("span", "", a.f.mini));
      const b = E("div", "mb");
      dot.className = "";
      void dot.offsetWidth;
      dot.className = "k-fly";
      let t = flat ? 0 : 420;
      C.after(t, () => add(pan, u, b));
      const w = writer(b);
      t += 560;
      for (const p of pieces(a.r)) {
        C.after(t, () => w(p));
        t += 55;
      }
      C.after(t + 80, () => {
        if (plottable(a.r)) add(pan, drawChart(a.img ? { ...a.r.chart, items: a.r.chart.items.slice(0, 3) } : a.r.chart));
      });
      if (!flat) C.after(t + 3300, () => run((k + 1) % A.length));
    };
    run(0);
  });
}
