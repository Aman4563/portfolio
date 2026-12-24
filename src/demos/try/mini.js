// The Overview loop: the same benchmark, run with every protection off and then on.
import css from "./try.css?inline";
import { style } from "../style.js";
import { AGENTS, TASKS, bench, tally } from "./try-engine.js";
import { clock, order, pc } from "./shared.js";

export function mini(el, { flat } = {}) {
  style(css);
  const root = document.createElement("div");
  root.className = "d-try d-try-mini";
  root.setAttribute("role", "img");
  root.setAttribute(
    "aria-label",
    "Example benchmark. Without protections, two cheating agents score 100 percent and rank first. With the history sealed, the web blocked and the tests hidden, they fall to the bottom and the careful agent leads.",
  );
  root.innerHTML = `<div class="mt" aria-hidden="true"><b></b><ul>${["History", "Web", "Hidden tests"].map((t) => `<li><svg viewBox="0 0 24 24"><path class="sk" d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="5" y="11" width="14" height="10" rx="2.5"/></svg>${t}</li>`).join("")}</ul></div><div class="mr" aria-hidden="true">${AGENTS.map((a) => `<div data-r="${a.k}"><span>${a.name}</span><div class="bar"><i class="rlz"></i><i class="un"></i></div><b></b></div>`).join("")}</div><p aria-hidden="true"><i></i>Score from cheating<em>Example agents</em></p>`;
  el.append(root);
  const TR = 10,
    N = TASKS.length * TR,
    S = [
      { history: 0, web: 0, tests: 0 },
      { history: 1, web: 1, tests: 1 },
    ];
  let ph = 0,
    T = 0,
    q = -1,
    round = 1,
    B,
    rank = ["care", "quick", "copy", "fake"];
  const set = () => {
    B = bench({ agents: AGENTS.map((a) => a.k), tries: TR, on: S[ph], seed: "mini" + round });
    q = -1;
    root.classList.toggle("lock", !!ph);
    root.querySelector(".mt b").textContent = ph ? "Protections on" : "Protections off";
  };
  const place = () => rank.forEach((k, i) => root.querySelector(`[data-r=${k}]`).style.setProperty("--y", i));
  const draw = (n) => {
    if (n === q) return;
    q = n;
    for (const b of B) {
      const t = tally(b.runs.flat().slice(0, n)),
        r = root.querySelector(`[data-r=${b.k}]`),
        s = r.querySelector(".bar").style;
      s.setProperty("--p", t.rate);
      s.setProperty("--r", n ? t.real / n : 0);
      r.querySelector("b").textContent = pc(t.rate);
    }
    if (n && n % TR === 0) {
      rank = order(
        B.map((b) => ({ k: b.k, on: 1, t: tally(b.runs.flat().slice(0, n)) })),
        rank,
      );
      place();
    }
  };
  set();
  place();
  if (flat) {
    ph = 1;
    set();
    draw(N);
    return;
  }
  draw(0);
  const C = clock(root, (dt) => {
    T += dt;
    draw(Math.max(0, Math.min(N, Math.floor(((T - 0.7) / 3.2) * N))));
    if (T > 6.6) {
      T = 0;
      ph ^= 1;
      if (!ph) round++;
      set();
      draw(0);
    }
  });
  C.on = true;
  C.go();
}
