// The Overview loop: a few rules begin and end as the date moves.
import css from "./rbi.css?inline";
import { style } from "../style.js";
import { RULES } from "./rbi-data.js";
import { EV, iso, num, say, statusOn } from "./engine.js";
import { chart, loop } from "./chart.js";

export function mini(el, { flat } = {}) {
  style(css);
  const rows = RULES.filter((r) => r.topic === "loan" || r.id === "rbi:nt:9838" || r.id === "rbi:nt:12300"),
    A = num("2021-06-01"),
    Z = num("2026-09-01");
  el.innerHTML =
    '<div class="d-rbi r-mini" role="img" aria-label="Rules begin, are replaced and are withdrawn as a date line moves from 2021 to 2026."><div class="r-mh"><p class="r-dt"></p><p class="r-st"></p></div><div class="r-sv"></div></div>';
  const root = el.firstElementChild,
    C = chart(root.querySelector(".r-sv"), rows, { mini: true }),
    d = root.querySelector(".r-dt"),
    s = root.querySelector(".r-st");
  let on = A,
    h = 0;
  const go = () => {
    C.set({ on });
    const k = iso(on),
      n = rows.filter((r) => statusOn(r, k).status === "in_force").length,
      g = rows.filter((r) => r.start <= k).length - n;
    d.textContent = say(k);
    s.textContent = `${n} in force, ${g} ended`;
  };
  new ResizeObserver(() => C.lay()).observe(root);
  if (flat) {
    on = num("2025-06-01");
    return go();
  }
  go();
  const L = loop(root, (dt) => {
    if (h > 0) {
      h -= dt;
      if (h <= 0 && on >= Z) on = A;
      return;
    }
    const p = on;
    on = Math.min(Z, on + Math.max(1, Math.round(dt * 330)));
    const e = EV.find(
      (n) =>
        n > p &&
        n <= on &&
        rows.some((r) => r.start === iso(n) || r.edges.some((x) => x.eff === iso(n) && rows.some((q) => statusOn(q, iso(n)).by === x))),
    );
    if (e) {
      on = e;
      h = 0.75;
    }
    if (on >= Z) h = 2.4;
    go();
  });
  L.start();
}
