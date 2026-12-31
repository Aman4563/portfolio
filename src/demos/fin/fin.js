import css from "./fin.css?inline";
import { style } from "../style.js";
import { F, CLAIMS, CHECKS, KINDS, kindsOf, run, catchers, show, fmt } from "./fin-data.js";
// A fact-checking line. Everything on screen is drawn from run(filing, mistakes, checks) and one clock, T.
const NAME = { quote: "Quote check", maths: "Maths check", blind: "Blind re‑check", gate: "Publish gate" },
  ALL = { r1: "year", r0: "digit", g: "base", p: "line", m: "digit", d: "line" };
const SH = { quote: "Quote <u>check</u>", maths: "Maths <u>check</u>", blind: "Blind <u>re‑check</u>", gate: "<u>Publish</u> gate" };
const IC = {
    pass: '<path d="M6 12.5l4 4 8-9"/>',
    fail: '<path d="M7 7l10 10M17 7L7 17"/>',
    na: '<path d="M8 12h8"/>',
    off: '<path d="M12 12h.01"/>',
  },
  SAY = { pass: "passed", fail: "caught a mistake", na: "does not apply", off: "switched off" };
const ico = (s) => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[s]}</svg>`,
  ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x)),
  START = 0.55,
  STEP = 0.62;
const list = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1));
export function mount(el, { flat } = {}) {
  style(css);
  const mist = { r1: "digit" },
    on = { quote: 1, maths: 1, blind: 1, gate: 1 };
  let all = false,
    R,
    T = 0,
    end = 0,
    playing = !flat,
    stepTo = 0,
    seen = false,
    raf = 0,
    last = 0,
    done = false,
    pinned = null,
    geo = null,
    opener = null;
  const root = document.createElement("div");
  root.className = "d-fin";
  const at = (c, y) => CLAIMS.find((k) => k.metric === c && k.year === y);
  root.innerHTML = `<div class="top"><h4>Choose a figure on the left to break it. Which check notices?</h4><p>Example company, simplified checks.</p></div>
<div class="belt"><section class="paper filing" aria-label="Example filing"><div class="ph"><b>Filing</b><span>₹ crore</span></div><div class="tb" role="table"><div role="row"><i role="columnheader"><s>Line</s></i>${F.years.map((y) => `<i role="columnheader">${y}</i>`).join("")}</div>${F.rows
    .map(
      (r, n) =>
        `<div role="row" data-row="${n}"><span role="rowheader">${r.name}</span>${r.v
          .map((v, i) => {
            const c = at(r.name, F.years[i]);
            return `<span role="cell">${c ? `<button data-c="${c.id}" aria-haspopup="dialog" aria-label="${c.name}, ${fmt(v)}. Break it">${fmt(v)}</button>` : fmt(v)}</span>`;
          })
          .join("")}</div>`,
    )
    .join("")}</div></section>
<svg class="wires" aria-hidden="true">${CLAIMS.map((c) => (c.metric ? `<path data-w="${c.id}"/>` : "")).join("")}</svg>
<section class="line" aria-label="Checks"><div class="heads"><span></span>${CHECKS.map((k) => `<button role="switch" aria-checked="true" aria-label="${NAME[k]}" data-k="${k}"><b>${SH[k]}</b><i></i></button>`).join("")}</div><div class="lanes"><div class="bars">${CHECKS.map((k) => `<i data-b="${k}"></i>`).join("")}</div>${CLAIMS.map((c, n) => `<div class="lane" data-l="${c.id}"><button class="cl" data-c="${c.id}" aria-haspopup="dialog"><span>${c.name}</span> <b></b></button>${CHECKS.map((k) => `<button class="mk" data-m="${c.id} ${k}" tabindex="-1"></button>`).join("")}<em class="chip" aria-hidden="true"></em></div>`).join("")}</div></section>
<section class="paper report" aria-label="Report"><div class="ph"><b>Report</b><span class="st"></span></div><p class="txt"></p><div class="rb2" aria-hidden="true">${["r0", "r1"].map((k) => `<div><span>${k === "r0" ? 2024 : 2025}</span><i data-g="${k}"></i></div>`).join("")}</div></section></div>
<div class="res"><div class="n"><b data-n="c">0</b><span>errors<br>caught</span></div><div class="n p"><b data-n="p">0</b><span>errors<br>published</span></div><p class="out" aria-live="polite"></p></div>
<div class="ctl"><button class="pri" data-a="all">Break all</button><button data-a="clear">Fix all</button><button data-a="play"></button><button data-a="step">Step</button><button data-a="twice" aria-pressed="false">Re-check every figure</button></div>
<div class="pop" role="dialog" aria-label="Choose a mistake" hidden></div>`;
  el.append(root);
  const $ = (q) => root.querySelector(q),
    $$ = (q) => [...root.querySelectorAll(q)],
    lane = Object.fromEntries(CLAIMS.map((c) => [c.id, $(`[data-l=${c.id}]`)]));
  const plan = (i, id) => {
    const s = i * 0.2,
      g = s + START + 3 * STEP,
      h = R.held[id];
    return { s, g, h, end: h ? g + 2.1 : g + 0.6 };
  };
  const PRE = { r1: "Revenue was ", r0: " against ", g: " Growth was ", p: " Net profit was ", m: " a margin of ", d: " Total debt was " },
    POST = { r1: ",", r0: " a year earlier.", g: ".", p: ",", m: ".", d: "." };
  function build() {
    R = run(F, mist, on, all);
    end = Math.max(...CLAIMS.map((c, i) => plan(i, c.id).end)) + 0.6;
    $$(".heads [data-k]").forEach((b) => b.setAttribute("aria-checked", !!on[b.dataset.k]));
    $$("[data-b]").forEach((b) => b.classList.toggle("off", !on[b.dataset.b]));
    $("[data-a=twice]").setAttribute("aria-pressed", all);
    for (const c of CLAIMS) {
      const L = lane[c.id],
        w = R.wrong[c.id];
      L.classList.toggle("bad", w);
      L.querySelector(".cl b").textContent = show(R.L[c.id]);
      L.querySelector(".cl").setAttribute(
        "aria-label",
        `${c.name} ${show(R.L[c.id])}, written by the agent${w ? ", wrong" : ""}. ${mist[c.id] ? "Change the mistake" : "Break it"}`,
      );
      for (const k of CHECKS) {
        const r = R.R[c.id][k],
          m = L.querySelector(`[data-m="${c.id} ${k}"]`);
        m.className = "mk " + r.s;
        m.innerHTML = `<i>${ico(r.s)}</i>`;
        m.setAttribute("aria-label", `${NAME[k]}, ${c.name}: ${SAY[r.s]}. ${r.why}`);
      }
    }
    $(".txt").innerHTML = CLAIMS.map((c) => {
      const o = R.out[c.id],
        w = R.pub[c.id],
        fx = R.wrong[c.id] && !w;
      return `<span data-f="${c.id}">${PRE[c.id]}<mark class="${w ? "wr" : fx ? "x" : ""}">${show(o)}</mark>${w ? ` <small>(should be ${o.unit === "%" ? fmt(R.truth[c.id]) + "%" : fmt(R.truth[c.id]) + (o.unit === "crore" ? "" : " crore")})</small>` : ""}${POST[c.id]}</span>`;
    }).join("");
    $$(".filing [data-c]").forEach((b) => b.classList.toggle("hit", !!mist[b.dataset.c]));
    wires();
  }
  // Lines from the cell each claim was read from to its place in the queue. A wrong year or line visibly starts elsewhere.
  function wires() {
    const w = $(".wires").getBoundingClientRect();
    if (!w.width) return;
    for (const c of CLAIMS) {
      if (!c.metric) continue;
      const L = R.L[c.id],
        row = F.rows.findIndex((r) => r.name === L.cite),
        a = $(`[data-row="${row}"]`).getBoundingClientRect(),
        b = lane[c.id].getBoundingClientRect(),
        y0 = a.top + a.height / 2 - w.top,
        y1 = b.top + b.height / 2 - w.top,
        p = $(`[data-w=${c.id}]`);
      p.setAttribute("d", `M0 ${y0}C${w.width * 0.55} ${y0} ${w.width * 0.45} ${y1} ${w.width} ${y1}`);
      p.classList.toggle("bad", R.wrong[c.id]);
    }
  }
  function size() {
    const b = $(".lanes").getBoundingClientRect();
    if (!b.width) return;
    const x = $$(`[data-l=r1] .mk`).map((m) => {
      const r = m.getBoundingClientRect();
      return r.left + r.width / 2 - b.left;
    });
    geo = { x, x0: Math.max(44, x[0] - (x[1] - x[0]) * 0.62), x1: b.width + (innerWidth > 860 ? 26 : 0) };
    // How far a moving figure may reach: it stays 8 px inside the card, however wide its text is.
    const card = (root.closest(".card") || root).getBoundingClientRect();
    geo.min = card.left - b.left + 8;
    geo.max = card.right - b.left - 8;
    wide.length = 0;
    wires();
    draw();
  }
  const cur = [],
    wide = [];
  function draw() {
    if (!geo) return;
    const shown = { c: 0, p: 0 };
    CLAIMS.forEach((c, i) => {
      const p = plan(i, c.id),
        L = lane[c.id],
        t = T - p.s,
        chip = L.querySelector(".chip");
      let x,
        fixed = false,
        vis = T > 0 && T < p.end;
      if (T < p.g + (p.h ? 0.5 : 0)) {
        const k = (t - START) / STEP;
        if (k < 0) x = geo.x0 + (geo.x[0] - geo.x0) * ease(t / START);
        else {
          const n = Math.min(3, Math.floor(k)),
            f = Math.min(1, k - n);
          x = n >= 3 ? geo.x[3] : geo.x[n] + (geo.x[n + 1] - geo.x[n]) * ease((f - 0.25) / 0.75);
        }
      } else if (p.h) {
        const u = T - p.g - 0.5;
        if (u < 0.6) x = geo.x[3] + (geo.x0 - geo.x[3]) * ease(u / 0.6);
        else {
          fixed = true;
          x = geo.x0 + (geo.x1 - geo.x0) * ease((u - 0.6) / 1);
        }
      } else x = geo.x[3] + (geo.x1 - geo.x[3]) * ease((T - p.g) / 0.6);
      const v = show(fixed ? R.out[c.id] : R.L[c.id]);
      if (cur[i] !== v) chip.textContent = cur[i] = v;
      chip.style.opacity = vis ? 1 : 0;
      const wr = !!R.wrong[c.id] && !fixed;
      chip.classList.toggle("wr", wr); // adds a sign, so it changes the width
      chip.classList.toggle("x", fixed);
      if (wide[i]?.of !== v + wr) wide[i] = { of: v + wr, half: chip.offsetWidth / 2 };
      const { half } = wide[i];
      x = Math.max(geo.min + half, Math.min(geo.max - half, x));
      chip.style.transform = `translate(${x.toFixed(1)}px,-50%) translateX(-50%)`;
      L.querySelectorAll(".mk").forEach((m, k) => m.classList.toggle("in", t >= START + k * STEP - 0.02));
      const f = $(`[data-f=${c.id}]`),
        arr = T >= p.end;
      f.classList.toggle("in", arr);
      if (R.wrong[c.id]) {
        if (R.pub[c.id]) {
          if (arr) shown.p++;
        } else if (p.h ? T >= p.g : arr) shown.c++;
      }
    });
    const v = {
        r0: Math.abs(R.out.r0.value * (R.out.r0.unit === "lakh" ? 0.01 : 1)),
        r1: Math.abs(R.out.r1.value * (R.out.r1.unit === "lakh" ? 0.01 : 1)),
      },
      mx = Math.max(v.r0, v.r1);
    for (const k in v) {
      const g = $(`[data-g=${k}]`),
        i = CLAIMS.findIndex((c) => c.id === k);
      g.style.transform = `scaleX(${T >= plan(i, k).end ? Math.max(0.006, v[k] / mx) : 0})`;
      g.classList.toggle("wr", R.pub[k]);
    }
    $("[data-n=c]").textContent = shown.c;
    $("[data-n=p]").textContent = shown.p;
    $(".n.p").classList.toggle("wr", shown.p > 0);
    const fin = T >= end;
    if (fin !== done) {
      done = fin;
      if (fin) {
        playing = false;
        outcome();
      }
    }
    const st = $(".st"),
      s = fin ? (R.published ? "Released, wrong" : "Released") : "Being checked";
    if (st.textContent !== s) {
      st.textContent = s;
      st.classList.toggle("wr", fin && R.published > 0);
    }
    const pb = $("[data-a=play]"),
      pt = fin ? "Play again" : playing ? "Pause" : "Play";
    if (pb.textContent !== pt) pb.textContent = pt;
    $("[data-a=step]").disabled = fin;
  }
  function outcome() {
    const o = $(".out");
    root.classList.remove("nudge");
    if (pinned) {
      const [c, k] = pinned.split(" ");
      o.textContent = `${NAME[k]}, ${CLAIMS.find((x) => x.id === c).name.toLowerCase()}: ${R.R[c][k].why}`;
      return;
    }
    if (!done) {
      o.textContent = "";
      return;
    }
    const base = CLAIMS.filter((c) => R.wrong[c.id] && mist[c.id]),
      esc = base.find((c) => R.pub[c.id]);
    if (!base.length) {
      o.textContent = "Every figure is right. Click one and break it.";
      return;
    }
    if (esc) {
      const id = esc.id,
        v = show(R.L[id]),
        by = catchers(F, mist, id, all);
      const n = (x) => x.map((k) => NAME[k].toLowerCase());
      o.textContent =
        `${esc.name} went out as ${v}${by.length || R.flag[id] ? ", which is wrong. " : ": "}` +
        (R.flag[id]
          ? `The ${list(n(R.flag[id]))} saw it, but with the gate off nothing stopped it.`
          : by.length === 1
            ? `Only the ${n(by)[0]} notices this kind of mistake.`
            : by.length
              ? `The ${n(by).join(" or the ")} would have noticed.`
              : "a real number from the wrong line. Only key figures are read twice.");
      if (!by.length && !R.flag[id]) root.classList.add("nudge");
      return;
    }
    const c = base[0],
      k = R.flag[c.id] || [];
    const why = k.length ? (R.R[c.id][k[0]].s === "fail" ? R.R[c.id][k[0]].why : "Its result was not possible.") : "";
    o.textContent =
      base.length > 1
        ? `All caught, sent back and read again. No single check found them all. Switch one off to see.`
        : `Caught by the ${list(k.map((x) => NAME[x].toLowerCase()))}. ${why} Now switch ${k.length > 1 ? "those off" : "it off"}.`;
  }
  const live = () => seen && !document.hidden && playing && !flat;
  function tick(t) {
    raf = 0;
    if (!live()) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    T += dt;
    if (stepTo && T >= stepTo) {
      T = stepTo;
      stepTo = 0;
      playing = false;
    }
    if (T >= end) T = end;
    draw();
    kick();
  }
  function kick() {
    if (!raf && live() && T < end) {
      raf = requestAnimationFrame(tick);
    }
  }
  const go = () => {
    last = performance.now();
    kick();
  };
  function restart() {
    pinned = null;
    build();
    done = false;
    $(".out").textContent = "";
    stepTo = 0;
    T = flat ? end : 0;
    playing = !flat;
    draw();
    go();
  }
  function close(back) {
    const p = $(".pop");
    if (p.hidden) return;
    p.hidden = true;
    opener?.setAttribute("aria-expanded", false);
    if (back) opener?.focus();
    opener = null;
  }
  function open(b) {
    const same = opener === b;
    close();
    if (same) return;
    opener = b;
    b.setAttribute("aria-expanded", true);
    const id = b.dataset.c,
      c = CLAIMS.find((x) => x.id === id),
      p = $(".pop");
    p.innerHTML = `<b>${c.name}<small>${c.metric ? "Filing: " : "Right answer: "}${show(run(F).L[id])}</small></b>${kindsOf(id)
      .map(
        (k) =>
          `<button data-x="${k}" aria-pressed="${mist[id] === k}"><span>${KINDS[k]}</span><i>${show(run(F, { ...mist, [id]: k }).L[id])}</i></button>`,
      )
      .join("")}${mist[id] ? '<button data-x=""><span>Read it correctly</span></button>' : ""}`;
    p.hidden = false;
    const r = root.getBoundingClientRect(),
      q = b.getBoundingClientRect(),
      w = p.offsetWidth,
      h = p.offsetHeight;
    let x = innerWidth > 860 ? q.right - r.left + 10 : q.left - r.left,
      y = innerWidth > 860 ? q.top - r.top - 60 : q.bottom - r.top + 6;
    p.style.left = Math.max(0, Math.min(r.width - w, x)) + "px";
    p.style.top = Math.max(0, Math.min(r.height - h, y)) + "px";
    p.dataset.id = id;
    p.querySelector("button").focus({ preventScroll: true });
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!e.target.closest(".pop,[data-c]")) close();
    if (!b) return;
    const d = b.dataset;
    if (d.c) open(b);
    else if ("x" in d) {
      const id = $(".pop").dataset.id;
      if (d.x) mist[id] = d.x;
      else delete mist[id];
      close(true);
      restart();
    } else if (d.k) {
      on[d.k] ^= 1;
      restart();
    } else if (d.m) {
      pinned = d.m;
      $$(".mk").forEach((m) => {
        m.tabIndex = m === b ? 0 : -1;
        m.classList.toggle("sel", m === b);
      });
      outcome();
    } else if (d.a === "all") {
      Object.assign(mist, ALL);
      restart();
    } else if (d.a === "clear") {
      for (const k in mist) delete mist[k];
      Object.assign(on, { quote: 1, maths: 1, blind: 1, gate: 1 });
      all = false;
      restart();
    } else if (d.a === "twice") {
      all = !all;
      restart();
    } else if (d.a === "play") {
      if (T >= end) return restart();
      playing = !playing;
      stepTo = 0;
      draw();
      go();
    } else if (d.a === "step") {
      const marks = [0, 1, 2, 3].map((k) => 1 + START + k * STEP + 0.05).concat(end);
      stepTo = marks.find((m) => m > T + 0.01) || end;
      if (flat) {
        T = stepTo;
        stepTo = 0;
        draw();
      } else {
        playing = true;
        draw();
        go();
      }
    }
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$(".pop").hidden) {
      e.stopPropagation();
      return close(true);
    }
    if (e.target.closest(".pop") && /^Arrow(Up|Down)$/.test(e.key)) {
      e.preventDefault();
      const b = $$(".pop button"),
        i = b.indexOf(document.activeElement);
      b[(i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus();
    }
    const m = e.target.closest?.(".mk"),
      D = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.key];
    if (m && D) {
      e.preventDefault();
      const a = $$(".mk"),
        n = a[a.indexOf(m) + D];
      if (n && n.classList.contains("in")) {
        m.tabIndex = -1;
        n.tabIndex = 0;
        n.focus();
      }
    }
  });
  root.addEventListener("focusout", (e) => {
    if (!$(".pop").hidden && e.relatedTarget && !root.querySelector(".pop").contains(e.relatedTarget) && e.relatedTarget !== opener)
      close();
  });
  $(".mk").tabIndex = 0;
  build();
  if (flat) {
    T = end;
  }
  new ResizeObserver(size).observe(root);
  document.fonts?.ready.then(size);
  size();
  if (flat) draw();
  new IntersectionObserver(
    (e) => {
      seen = e.at(-1).isIntersecting;
      go();
    },
    { threshold: 0.15 },
  ).observe(root);
  document.addEventListener("visibilitychange", go);
}
