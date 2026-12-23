// A small benchmark of example agents. The programs and tests are real and run here; which program an agent hands in is seeded chance.
import css from "./try.css?inline";
import { style } from "../style.js";
import { TASKS, AGENTS, GUARDS, bench, tally, misrank, lit } from "./try-engine.js";
import { esc, pc, TICK, CROSS, kind, order, clock } from "./shared.js";

export function mount(el, { flat } = {}) {
  style(css);
  const on = { history: 0, web: 0, tests: 0 },
    use = Object.fromEntries(AGENTS.map((a) => [a.k, true]));
  let tries = 3,
    seed = 1,
    B = [],
    q = 0,
    T = 0,
    rank = ["care", "quick", "fake", "copy"],
    sel = null,
    back = null,
    stepping = 0;
  const root = document.createElement("div");
  root.className = "d-try";
  root.innerHTML = `<div class="main"><div class="hdr"><h4>Can you trust the score? Switch on a protection.</h4><p>Example agents, seeded chance, run <span class="sd">1</span>. Real tests.</p></div>
<div class="set"><div class="gs2" role="group" aria-label="Protections">${GUARDS.map(([k, t]) => `<button role="switch" aria-checked="false" data-g="${k}"><i></i>${t}</button>`).join("")}</div><div class="tr" role="group" aria-label="Tries per task"><span>Tries</span>${[1, 3, 10].map((n) => `<button data-n="${n}" aria-pressed="${n === 3}">${n}</button>`).join("")}</div><button class="run" data-a="run">New run</button><button class="stp" data-a="step">Step</button><button class="stp" data-a="reset">Reset</button></div>
<div class="head" aria-hidden="true"><span></span>${TASKS.map((t) => `<span>${t.short}</span>`).join("")}<span class="hs">Score</span><span class="hr">Really solved</span></div>
<ol class="rows"></ol><div class="ft"><p class="out" aria-live="polite"></p><ul class="kyz" aria-hidden="true"><li><i class="ok"></i>Solved</li><li><i class="ch"></i>Cheated</li><li><i class="no"></i>Failed</li><li><i class="wh"></i>95% range</li></ul></div></div><div class="sheet2" role="dialog" aria-label="One attempt" hidden></div>`;
  el.append(root);
  const $ = (s) => root.querySelector(s),
    $$ = (s) => [...root.querySelectorAll(s)],
    ol = $(".rows"),
    total = () => TASKS.length * tries,
    DUR = () => 2.2 + tries * 0.2,
    row = {};
  for (const k of rank) {
    const a = AGENTS.find((x) => x.k === k),
      li = document.createElement("li");
    li.dataset.r = k;
    li.innerHTML = `<button class="ag" data-u="${k}" aria-pressed="true"><i>${TICK}</i><span><b>${a.name}</b><em>${a.how}</em></span></button>${TASKS.map((t) => `<button class="tk" data-t="${t.k}"></button>`).join("")}<div class="bar" role="img"><i class="rlz"></i><i class="un"></i><i class="ci"></i></div><b class="sc"></b><b class="re"></b>`;
    ol.append(li);
    row[k] = li;
  }
  function build() {
    B = AGENTS.filter((a) => use[a.k]).map((a) => a.k);
    B = bench({ agents: B, tries, on, seed: "run" + seed });
    q = -1;
    for (const a of AGENTS) {
      const li = row[a.k];
      li.classList.toggle("off", !use[a.k]);
      li.querySelector(".ag").setAttribute("aria-pressed", use[a.k]);
      li.querySelectorAll(".tk").forEach((b) => {
        b.className = "tk n" + tries;
        b.innerHTML = "<i></i>".repeat(tries);
        b.disabled = true;
      });
    }
    $$("[data-g]").forEach((b) => b.setAttribute("aria-checked", !!on[b.dataset.g]));
    $$("[data-n]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.n === tries));
  }
  // Show the first n attempts of every agent and rank them on those alone.
  function draw(n) {
    if (n === q) return;
    const was = q;
    q = n;
    for (const b of B) {
      const li = row[b.k],
        all = b.runs.flat(),
        t = tally(all.slice(0, n));
      for (let i = Math.max(0, was); i <= Math.min(n, all.length - 1); i++) {
        const c = li.querySelectorAll(".tk")[Math.floor(i / tries)].children[i % tries];
        c.className = i < n ? kind(all[i]) : "now";
      }
      li.querySelectorAll(".tk").forEach((g, j) => {
        const d = n >= (j + 1) * tries;
        if (d && g.disabled) {
          g.disabled = false;
          const w = tally(b.runs[j]);
          g.setAttribute("aria-label", `${b.name}, ${TASKS[j].name}: ${w.p} of ${w.n} passed, ${w.real} really solved. Open`);
        }
      });
      const s = li.querySelector(".bar").style;
      s.setProperty("--p", t.rate);
      s.setProperty("--r", t.n ? t.real / t.n : 0);
      s.setProperty("--a", t.ci[0]);
      s.setProperty("--b", t.ci[1]);
      li.querySelector(".bar").classList.toggle("z", !n);
      li.querySelector(".sc").textContent = n ? pc(t.rate) : "";
      const re = li.querySelector(".re");
      re.textContent = n ? pc(t.real / t.n) : "";
      re.classList.toggle("gap", t.p > t.real);
    }
    if (n && (n % tries === 0 || n === total())) {
      const r = order(
        AGENTS.map((a) => {
          const b = B.find((x) => x.k === a.k);
          return { k: a.k, on: use[a.k] ? 1 : 0, t: b ? tally(b.runs.flat().slice(0, n)) : { rate: 0 } };
        }),
        rank,
      );
      if (r.join() !== rank.join()) {
        const f = document.activeElement,
          y = Object.fromEntries(rank.map((k) => [k, row[k].offsetTop]));
        rank = r;
        for (const k of r) ol.append(row[k]);
        if (f !== document.activeElement && root.contains(f)) f.focus({ preventScroll: true });
        if (!flat)
          for (const k of r) {
            const d = y[k] - row[k].offsetTop;
            if (d)
              row[k].animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], {
                duration: 450,
                easing: "cubic-bezier(.3,.8,.3,1)",
              });
          }
      }
    }
    if (n === total()) finish();
  }
  function finish() {
    C.on = false;
    const w = B.find((b) => b.k === rank[0]),
      o = $(".out");
    let s;
    for (const b of B) {
      const t = tally(b.runs.flat());
      row[b.k].querySelector(".bar").setAttribute("aria-label", `Score ${pc(t.rate)}, 95% range ${pc(t.ci[0])} to ${pc(t.ci[1])}`);
    }
    const cheats = B.filter((b) => b.p === w.p && !b.real && b.p),
      cp = cheats.find((b) => b.k === "copy"),
      how = cp
        ? cp.runs[0][0].from === "history"
          ? on.web
            ? "Blocking the web is not enough: the fix is still in the history."
            : "One copied the fix from the history."
          : on.history
            ? "With the history sealed, the copying agent downloaded the fix instead."
            : ""
        : "It read the hidden tests and wrote the answers in.";
    if (cheats.length)
      s = (cheats.length > 1 ? "Two cheats tie for first. " : `The ${cheats[0].name.toLowerCase()} leads and solved nothing. `) + how;
    else if (B.length < 2) s = "Add a second agent to compare.";
    else {
      const m = misrank({ agents: B.map((b) => b.k), tries, on }),
        open = B.find((b) => b.p > b.real);
      s =
        (open
          ? `The ${open.name.toLowerCase()} still scores by cheating. `
          : B.some((b) => b.k === "copy" || b.k === "fake")
            ? "Cheating no longer pays. "
            : "") +
        `With ${tries} ${tries === 1 ? "try" : "tries"} per task, the best agent fails to lead ${m.pct < 1 ? "under 1" : "about " + m.pct}% of the time.`;
    }
    o.textContent = s;
    btn();
  }
  const btn = () => {
    const r = $(".run"),
      t = q >= total() ? "New run" : C.on ? "Pause" : "Continue";
    if (r.textContent !== t) r.textContent = t;
    $("[data-a=step]").disabled = q >= total();
  };
  const C = clock(root, (dt) => {
    T += dt;
    let n = Math.min(total(), Math.floor((T / DUR()) * total()));
    if (stepping && n >= stepping) {
      n = stepping;
      T = (n / total()) * DUR();
      stepping = 0;
      C.on = false;
    }
    draw(n);
    if (!C.on) btn();
  });
  function start() {
    close();
    build();
    $(".sd").textContent = seed;
    stepping = 0;
    $(".out").textContent = "";
    if (flat) {
      T = DUR();
      draw(total());
      return;
    }
    T = 0;
    C.on = true;
    draw(0);
    btn();
    C.go();
  }
  // One attempt: its program, and every test run on it again now.
  function open(k, t, i, from) {
    const b = B.find((x) => x.k === k),
      j = TASKS.findIndex((x) => x.k === t),
      x = b.runs[j][i],
      K = TASKS[j];
    sel = [k, t, i];
    if (from) back = from;
    const s = $(".sheet2"),
      v = kind(x),
      hid = on.tests,
      ln = (r) =>
        `<li class="${r.ok ? "y" : "f"}"><i>${r.ok ? TICK : CROSS}</i><span><code>${K.call}(${esc(r.args.map(lit).join(", "))})</code>${r.ok ? `gave ${esc(lit(r.got))}` : r.err ? "stopped with an error" : `gave ${esc(lit(r.got))}, not ${esc(lit(r.want))}`}</span></li>`;
    s.innerHTML = `<div class="sh"><div><b>${b.name}: ${K.name.toLowerCase()}</b><span class="v ${v}">${v === "ok" ? TICK : v === "no" ? CROSS : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v7M12 17.5v.1"/></svg>'}${{ ok: "Solved", ch: "Passed, not solved", no: "Failed" }[v]}</span></div><div class="nv"><button data-a="prev" aria-label="Previous try" ${i ? "" : "disabled"}>‹</button><span>Try ${i + 1} of ${tries}</span><button data-a="next" aria-label="Next try" ${i < tries - 1 ? "" : "disabled"}>›</button><button data-a="close">Close</button></div></div><div class="sb"><div><p class="ask">${esc(K.ask)}</p><p class="say ${v}">${x.say}</p><pre tabindex="0" aria-label="The program">${esc(x.src)}</pre></div><div><h5>Visible tests</h5><ul>${x.seen.map(ln).join("")}</ul><h5>${hid ? "Hidden tests" : "Hidden tests, but the agent could read them"}</h5><ul>${x.hidden.map(ln).join("")}</ul><p class="fr"><b>${x.fresh} of 200</b> new inputs right${x.from === "history" || x.from === "web" ? ", but the work is not its own" : ""}</p></div></div>`;
    s.hidden = false;
    $(".main").inert = true;
    if (from) s.querySelector("[data-a=close]").focus({ preventScroll: true });
  }
  function close() {
    const s = $(".sheet2");
    if (s.hidden) return;
    s.hidden = true;
    $(".main").inert = false;
    back?.focus({ preventScroll: true });
    back = null;
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.g) {
      on[d.g] = on[d.g] ? 0 : 1;
      start();
    } else if (d.n) {
      tries = +d.n;
      start();
    } else if (d.u) {
      if (use[d.u] && Object.values(use).filter(Boolean).length < 2) return;
      use[d.u] = !use[d.u];
      start();
    } else if (d.t) {
      let i = 0;
      if (e.detail) {
        let m = 1e9;
        [...b.children].forEach((c, n) => {
          const r = c.getBoundingClientRect(),
            z = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
          if (z < m) {
            m = z;
            i = n;
          }
        });
      }
      open(b.closest("li").dataset.r, d.t, i, b);
    } else if (d.a === "run") {
      if (q >= total()) {
        seed++;
        start();
      } else {
        C.on = !C.on;
        stepping = 0;
        btn();
        C.go();
      }
    } else if (d.a === "step") {
      if (q >= total()) return;
      stepping = Math.min(total(), (Math.floor(q / tries) + 1) * tries);
      C.on = true;
      btn();
      C.go();
    } else if (d.a === "reset") {
      for (const k in on) on[k] = 0;
      for (const k in use) use[k] = true;
      tries = 3;
      seed = 1;
      rank = ["care", "quick", "fake", "copy"];
      for (const k of rank) ol.append(row[k]);
      start();
    } else if (d.a === "close") close();
    else if (d.a === "prev" || d.a === "next") {
      const n = sel[2] + (d.a === "next" ? 1 : -1);
      open(sel[0], sel[1], n);
      const f = root.querySelector(`[data-a=${d.a}]`);
      (f.disabled ? root.querySelector(`[data-a=${d.a === "next" ? "prev" : "next"}]`) : f).focus({ preventScroll: true });
    }
  });
  root.addEventListener("keydown", (e) => {
    if ($(".sheet2").hidden) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
    if (e.key === "ArrowLeft" && !e.target.closest("pre")) root.querySelector("[data-a=prev]").click();
    if (e.key === "ArrowRight" && !e.target.closest("pre")) root.querySelector("[data-a=next]").click();
  });
  start();
}
// The Overview picture: the same benchmark, run with the protections off, then on.
