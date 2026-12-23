// Lumen AI Notes: study for a year in a minute. The scheduler is Lumen's own code (fsrs.js, its "Adaptive" option).
// Then a simulated learner studies 24 cards with that scheduler, and again by re-reading in a fixed order with the same number of reviews.
import css from "./lum.css?inline";
import { style } from "../style.js";
import {
  fsrsGrade,
  retrievability as rec,
  nextRecallStability,
  nextForgetStability,
  nextDifficulty,
  initStability,
  initDifficulty,
} from "./fsrs.js";
import { DECK, ALL, LESSON, TOPIC } from "./lum-data.js";
const DAY = 864e5,
  T0 = Date.UTC(2026, 0, 1),
  RATE = [0, "again", "hard", "good", "easy"];
const span = (d) =>
  d < 1 ? "10 min" : d < 45 ? `${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"}` : `${Math.round(d / 30.4)} months`;
const grade = (it, r, t) => {
  const at = new Date(T0 + t * DAY),
    g = fsrsGrade(it, r, at);
  return {
    it: {
      ...it,
      stability: g.stability,
      difficulty: g.difficulty,
      fsrsState: g.fsrsState,
      reviewCount: (it.reviewCount || 0) + 1,
      repetitions: r === "again" ? 0 : (it.repetitions || 0) + 1,
      lastReviewedAt: at.toISOString(),
    },
    d: g.intervalDays,
  };
};

/* ---- the simulation ----
   Both plans: same 24 cards (six each of easy, good, hard and forgotten at first sight), same first day per card, same FSRS memory curve,
   same number of reviews. A review is one card seen on one day. "m" is the learner's memory strength: 0.5 forgets twice as fast as the
   scheduler expects, and the scheduler is not told. A re-read counts as a full review, which is generous to the fixed plan. */
export const N = 24,
  EMIN = 21,
  EMAX = 364,
  STEP = 7,
  AFTER = 90,
  SEEDS = 60;
const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const deck = () =>
  Array.from({ length: N }, (_, i) => {
    const g = 4 - Math.floor(i / 6),
      ord = (i * 7) % N;
    return { i, g, ord, day: Math.floor(ord / 3), S: initStability(g), D: initDifficulty(g) };
  });
const review = (c, t, m, u) => {
  const p = rec(t - c.t, m * c.S),
    ok = u < p;
  c.S = ok ? nextRecallStability(c.D, c.S, p, 3) : nextForgetStability(c.D, c.S, p);
  c.D = nextDifficulty(c.D, ok ? 3 : 1);
  c.t = t;
  c.log.push([t, c.S, ok]);
  return ok;
};
export function scheduled(m, seed, H = EMAX) {
  return deck().map((c) => {
    const u = rng(seed * 997 + c.i);
    let it = {},
      t = c.day,
      d;
    const g = (r) => {
      const x = grade(it, r, t);
      it = x.it;
      d = x.d;
    };
    c.t = t;
    c.log = [[t, c.S, true]];
    g(RATE[c.g]);
    while (d < 1) g("good");
    for (t += d; t < H; t += d) {
      g(review(c, t, m, u()) ? "good" : "again");
      while (d < 1) g("good");
    }
    return c;
  });
}
export const upto = (cards, E) => cards.reduce((a, c) => a + c.log.filter((l) => l[0] < E).length, 0);
export function fixedPlan(m, E, total, seed) {
  const o = deck().sort((a, b) => a.ord - b.ord),
    U = o.map((c) => rng(seed * 991 + c.i)),
    L = total - N,
    st = N / 3 - 1;
  o.forEach((c) => {
    c.t = c.day;
    c.log = [[c.day, c.S, true]];
  });
  for (let k = 0; k < L; k++) {
    const c = o[k % N];
    review(c, Math.max(c.t + 1, Math.round(st + ((k + 1) * (E - 1 - st)) / L)), m, U[k % N]());
  }
  return o.sort((a, b) => a.i - b.i);
}
export const level = (c, t, E, m) => {
  let l = null;
  for (const q of c.log) {
    if (q[0] > t || q[0] >= E) break;
    l = q;
  }
  return l ? rec(t - l[0], m * l[1]) : 0;
};
export const mean = (cards, t, E, m) => cards.reduce((a, c) => a + level(c, t, E, m), 0) / N;
export function point(m, E, seed, A = scheduled(m, seed)) {
  const n = upto(A, E),
    B = fixedPlan(m, E, n, seed);
  return { n, nb: upto(B, E), a: mean(A, E, E, m), b: mean(B, E, E, m), la: mean(A, E + AFTER, E, m), lb: mean(B, E + AFTER, E, m) };
}
const cache = {};
// Averages over many learners for every exam date, worked out in slices so the page stays smooth.
function curve(m, cb, sync) {
  const c = (cache[m] ??= {
    seed: 0,
    p: Array.from({ length: (EMAX - EMIN) / STEP + 1 }, () => ({ n: 0, nb: 0, a: 0, b: 0, la: 0, lb: 0 })),
  });
  const slice = () => {
    const t = performance.now();
    while (c.seed < SEEDS && (sync || performance.now() - t < 9)) {
      const A = scheduled(m, ++c.seed);
      c.p.forEach((q, i) => {
        const x = point(m, EMIN + i * STEP, c.seed, A);
        for (const k in x) q[k] += x[k];
      });
    }
    if (c.seed < SEEDS) c.tm = setTimeout(slice, 0);
    cb(c);
  };
  clearTimeout(c.tm);
  slice();
}
export const averages = (m, sync = true) => {
  let r;
  curve(m, (c) => (r = c), sync);
  return r;
};

/* ---- drawing ---- */
const INK = "#0E1628",
  SOFT = "#4C576C",
  BLUE = "#1F4FE0",
  ORG = "#E4572E",
  F = "'Hanken Grotesk',sans-serif";
function fitc(cv) {
  const r = cv.getBoundingClientRect(),
    d = Math.min(2, devicePixelRatio || 1);
  if (!r.width) return null;
  const w = Math.round(r.width * d),
    h = Math.round(r.height * d);
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const g = cv.getContext("2d");
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  return { g, W: r.width, H: r.height };
}
const up = (v, f = 0.6) => Math.max(0, (v - f) / (1 - f));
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
      if (go && !raf) raf = requestAnimationFrame(f);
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

// Every card of the simulated deck by name, from easiest to hardest.
const PICK =
  '<option value="-1">all 24 cards</option>' +
  ["Easiest", "Medium", "Hard", "Hardest"]
    .map(
      (t, k) =>
        `<optgroup label="${t}">${Array.from({ length: 6 }, (_, j) => k * 6 + j)
          .map((i) => `<option value="${i}">${ALL[(i * 7) % N]}</option>`)
          .join("")}</optgroup>`,
    )
    .join("");
export function mount(el, { flat } = {}) {
  style(css);
  el.innerHTML = `<div class="d-lum${flat ? " l-flat" : ""}"><div class="l-top"><div class="l-seg" role="group" aria-label="View"><button data-m="0" aria-pressed="true">Study it yourself</button><button data-m="1" aria-pressed="false">Let it run</button></div><p class="l-day"><b></b> <span></span></p><button data-a="again" class="l-re">Start again</button><label class="l-pick" hidden><span>Follow</span><select>${PICK}</select></label></div>
 <div class="l-one"><div class="l-card"><p class="l-ct"></p><div class="l-flip"><div class="l-in"><div class="l-f"><p class="l-tp"><span>${TOPIC}</span><b></b></p><p class="l-qn"></p><p class="l-se"></p></div><div class="l-b"><p class="l-tp"><span>Answer</span><b></b></p><p class="l-qs"></p><p class="l-as"></p></div></div></div><div class="l-rt"></div></div><div class="l-mem"><p class="l-hd">Chance you remember each card <span>Each bar runs from 70% up to 100%.</span></p><canvas role="img"></canvas></div></div>
 <div class="l-two" hidden><div class="l-fs">${["Lumen’s Adaptive mode", "Fixed plan, cards in turn"].map((t, i) => `<div class="l-fd"><p class="l-hd">${t} <span></span></p><canvas data-f="${i}" role="img"></canvas></div>`).join("")}</div>
 <div class="l-low"><div class="l-cv"><p class="l-hd">Remembered, by exam date</p><div class="l-cw"><canvas role="img"></canvas><input type="range" min="${EMIN}" max="${EMAX}" step="${STEP}" aria-label="Exam day"></div></div>
 <div class="l-res"><div class="l-nums"><p><b data-k="a"></b><span>Scheduler</span></p><p><b data-k="b"></b><span>Fixed plan</span></p></div><p class="l-say"></p><div class="l-ms" role="group" aria-label="The learner’s memory"><span>Memory</span>${[
   [0.5, "Weak"],
   [1, "Typical"],
   [2, "Strong"],
 ]
   .map(([v, t]) => `<button data-s="${v}" aria-pressed="${v === 1}">${t}</button>`)
   .join("")}<button data-a="run" class="l-go">Play</button></div></div></div>
 <p class="l-note">Simulated: ${SEEDS} learners and made-up card difficulty, with equal reviews. Adaptive is an optional mode in Lumen.</p></div><p class="l-sr" aria-live="polite"></p></div>`;
  const root = el.firstElementChild,
    $ = (q) => root.querySelector(q),
    tell = (t) => ($(".l-sr").textContent = t),
    fmt = (v) => Math.round(v * 100) + "%";
  let mode = 0;

  /* ---- one: you answer ---- */
  const mc = $(".l-mem canvas");
  let back = false,
    late = false,
    C,
    now,
    goal,
    cur,
    open,
    done,
    count,
    auto,
    ends = null;
  const lv = (c, t) => {
    let l = null;
    for (const q of c.log) {
      if (q[0] > t) break;
      l = q;
    }
    return l ? rec(t - l[0], l[1]) : 0;
  };
  const put = (c, r, t) => {
    const x = grade(c.it, r, t);
    c.it = x.it;
    c.log.push([t, x.it.stability, r]);
    c.due = t + x.d;
    return x.d;
  };
  const next = () => C.filter((c) => c.due != null).sort((a, b) => a.due - b.due || a.i - b.i)[0];
  function begin() {
    ends = null;
    back = false;
    glow = 0;
    hit = null;
    view = 100;
    C = DECK.map((d, i) => ({ ...d, i, it: {}, log: [], due: i }));
    now = 0;
    count = 0;
    open = false;
    done = false;
    cur = null;
    auto = true;
    // The first weeks are answered for the visitor, so that the deck is already alive.
    const first = ["good", "hard", "easy", "again", "good", "hard"];
    for (;;) {
      const c = next();
      if (c.due >= 20) break;
      put(c, c.log.length ? "good" : first[c.i], c.due);
    }
    goal = next().due;
    if (flat) {
      now = goal;
      arrive();
    } else {
      card();
      draw1();
      L.start();
    }
  }
  function arrive() {
    now = goal;
    if (ends) {
      finish();
      return;
    }
    if (flat) L.stop();
    auto = false;
    cur = next();
    late = now - cur.due >= 1;
    open = false;
    card();
    draw1();
    if (cur.said !== false) tell(`Day ${Math.floor(now)}. ${cur.q}`);
  }
  function finish() {
    done = true;
    open = false;
    now = 365;
    cur = null;
    card();
    draw1();
    const m = C.reduce((a, c) => a + lv(c, 365), 0) / C.length;
    tell(`One year, ${count} answers. You would still remember ${fmt(m)} of the deck.`);
  }
  const face = (c, q) => {
    $(".l-qn").textContent = q || c.q;
    root.querySelectorAll(".l-tp b").forEach((b) => (b.textContent = c ? "Question " + c.n : ""));
    $(".l-f .l-tp span").textContent = c ? TOPIC : "One year";
    const s = c ? c.log.filter((l) => l[0] <= now) : [];
    $(".l-se").textContent = !c
      ? ""
      : s.length
        ? `Studied on ${new Set(s.map((l) => Math.floor(l[0]))).size} day${Math.floor(s[0][0]) === Math.floor(s.at(-1)[0]) ? "" : "s"}, last on day ${Math.floor(s.at(-1)[0])}`
        : "New card";
  };
  function card() {
    const f = $(".l-flip"),
      rt = $(".l-rt");
    f.classList.toggle("l-open", open);
    $(".l-card").classList.toggle("l-wait", !cur && !done);
    if (done) {
      const m = C.reduce((a, c) => a + lv(c, 365), 0) / C.length;
      $(".l-ct").textContent = "Day 365";
      face(null, `A year in ${count} answers. You would still remember ${fmt(m)} of the deck.`);
      rt.innerHTML = '<button data-m="1" class="l-wide">Let it run for months</button>';
      return;
    }
    if (!cur) {
      $(".l-ct").textContent = auto
        ? "The first weeks are filled in for you."
        : ends
          ? "No card is due before the year ends."
          : `Next card in ${span(goal - now)}`;
      rt.innerHTML = '<p class="l-pass">Days pass. Memory fades.</p>';
      return;
    }
    $(".l-ct").textContent = `${late ? "Overdue" : "Due today"}. ${fmt(lv(cur, now))} likely to remember.`;
    face(cur);
    $(".l-qs").textContent = cur.q;
    $(".l-as").textContent = cur.a;
    rt.innerHTML = open
      ? [
          ["again", "Forgot"],
          ["hard", "Hard"],
          ["good", "Good"],
          ["easy", "Easy"],
        ]
          .map(([k, n]) => `<button data-r="${k}">${n}<small>${span(grade(cur.it, k, now).d)}</small></button>`)
          .join("")
      : `<button data-a="flip" class="l-wide l-big">Show the answer</button><button data-a="skip">Skip 30 days</button><p class="l-les">${LESSON}</p>`;
  }
  function answer(r) {
    open = false;
    hit = cur;
    glow = 1;
    const d = put(cur, r, now);
    count++;
    const n = next();
    $(".l-flip").classList.remove("l-open");
    tell(`Back in ${span(d)}.`);
    cur = null;
    ends = n.due >= 365;
    goal = ends ? 365 : Math.max(now, n.due);
    if (flat || goal - now < 0.5) {
      if (flat) now = goal;
      return arrive();
    }
    speed = Math.max(9, (goal - now) / 1.5);
    card();
    draw1();
    L.start();
  }
  let speed = 9,
    hit = null,
    glow = 0,
    view = 100;
  // The calendar shows about three months at first and widens as the reviews spread out.
  const want = () => Math.min(365, Math.max(100, now * 1.2 + 12, ...C.map((c) => (c.due || 0) + 8))),
    zoom = (dt) => {
      const w = want();
      view = flat || !dt ? w : Math.abs(w - view) < 0.5 ? w : view + (w - view) * Math.min(1, dt * 3);
    };
  const fit = (g, t, w) => {
    if (g.measureText(t).width <= w) return t;
    while (g.measureText(t + "…").width > w) t = t.slice(0, -1);
    return t.trimEnd() + "…";
  };
  const wrap = (g, t, w) => {
    const o = [""];
    for (const x of t.split(" ")) {
      const n = (o.at(-1) + " " + x).trim();
      if (g.measureText(n).width <= w) o[o.length - 1] = n;
      else o.push(x);
    }
    return o;
  };
  function draw1() {
    if (flat) zoom(0);
    const o = fitc(mc);
    if (!o) return;
    const { g, W, H } = o,
      mob = innerWidth <= 860,
      NW = mob ? 6 : W < 560 ? 186 : 226,
      PW = W - NW - (mob ? 50 : 58),
      X = (d) => NW + (PW * d) / view,
      ax = 24,
      lh = (H - ax) / C.length,
      ls = mob ? 14 : 15;
    g.textBaseline = "alphabetic";
    const band = (i) => {
        const y0 = i * lh + (mob ? 22 : 10);
        return [y0, (i + 1) * lh - (mob ? 5 : 9) - y0];
      },
      bars = (x, w, col) => {
        g.fillStyle = col;
        C.forEach((c, i) => {
          const [y, h] = band(i);
          g.fillRect(x, y, w, h);
        });
      };
    if (cur) {
      const i = cur.i;
      g.fillStyle = "#EAF0FF";
      g.beginPath();
      g.roundRect(0, i * lh + 1, W, lh - 2, 8);
      g.fill();
    }
    g.font = `500 ${ls}px ${F}`;
    for (let m = 0; m <= 12; m += view < 230 ? (mob && view >= 150 ? 2 : 1) : 3) {
      const x = X(m * 30.4);
      if (m * 30.4 > view + 1) break;
      bars(x, 1, "#E3D8CB");
      g.fillStyle = SOFT;
      g.textAlign = m ? "center" : "left";
      g.fillText(m ? `${m} mo` : "Start", Math.min(x, W - 22), H - 5);
    }
    C.forEach((c, i) => {
      const [y0, h] = band(i),
        yb = y0 + h,
        Y = (v) => yb - up(v, 0.7) * h,
        on = c === cur;
      g.fillStyle = "#DDD5CA";
      g.fillRect(X(0), yb, PW, 1);
      g.fillStyle = "#EEE8DF";
      g.fillRect(X(0), y0, PW, 1);
      const seen = c.log.filter((l) => l[0] <= now);
      if (seen.length) {
        g.beginPath();
        g.moveTo(X(seen[0][0]), yb);
        seen.forEach((l, k) => {
          const e = seen[k + 1] ? seen[k + 1][0] : now,
            n = Math.max(2, Math.ceil((X(e) - X(l[0])) / 2));
          for (let j = 0; j <= n; j++) {
            const t = l[0] + ((e - l[0]) * j) / n;
            g.lineTo(X(t), Y(rec(t - l[0], l[1])));
          }
        });
        g.lineTo(X(now), yb);
        g.closePath();
        const G = g.createLinearGradient(0, y0, 0, yb);
        G.addColorStop(0, "#1F4FE0");
        G.addColorStop(1, "#9DB6FF");
        g.fillStyle = G;
        g.fill();
        const l = seen.at(-1),
          z = Math.min(view, c.due ?? 365);
        if (z > now) {
          g.beginPath();
          for (let j = 0; j <= 20; j++) {
            const t = now + ((z - now) * j) / 20;
            g.lineTo(X(t), Y(rec(t - l[0], l[1])));
          }
          g.strokeStyle = "#8FA4DA";
          g.lineWidth = 1.5;
          g.setLineDash([3, 3]);
          g.stroke();
          g.setLineDash([]);
          if (c.due <= view) {
            g.beginPath();
            g.arc(X(z), Y(rec(z - l[0], l[1])), 4, 0, 7);
            g.fillStyle = "#fff";
            g.fill();
            g.strokeStyle = BLUE;
            g.lineWidth = 2;
            g.stroke();
          }
        }
        if (c === hit && glow > 0) {
          g.beginPath();
          g.arc(X(l[0]), y0, 5 + (1 - glow) * 20, 0, 7);
          g.globalAlpha = glow;
          g.strokeStyle = l[2] === "again" ? ORG : BLUE;
          g.lineWidth = 3;
          g.stroke();
          g.globalAlpha = 1;
        }
        seen.forEach((l) => {
          g.beginPath();
          g.arc(X(l[0]), y0, mob ? 2.6 : 3.2, 0, 7);
          g.fillStyle = l[2] === "again" ? ORG : INK;
          g.fill();
        });
        g.textAlign = "right";
        g.fillStyle = INK;
        g.font = `700 ${mob ? 15 : 17}px ${F}`;
        g.fillText(fmt(lv(c, now)), W - 6, yb - h / 2 + 6);
      }
      // Names have their own column, or their own line on phones, so nothing is drawn across them.
      g.textAlign = "left";
      g.fillStyle = INK;
      g.font = `${on ? 700 : 500} ${ls}px ${F}`;
      if (mob) g.fillText(fit(g, c.q, W - 10), 6, i * lh + 14);
      else {
        const T = wrap(g, c.q, NW - 60);
        T.forEach((t, k) => g.fillText(t, 8, i * lh + lh / 2 + 5 + (k - (T.length - 1) / 2) * 17));
      }
      if (!mob && !i) {
        g.font = `500 15px ${F}`;
        g.fillStyle = SOFT;
        g.textAlign = "right";
        g.fillText("100%", NW - 6, y0 + 9);
        g.fillText("70%", NW - 6, yb + 3);
      }
    });
    bars(X(now) - 1, 2, INK);
    if (!L.on) mc.setAttribute("aria-label", C.map((c) => `${c.q} ${fmt(lv(c, now))}`).join(". "));
    day(now);
  }
  const day = (d, t = "") => {
    $(".l-day b").textContent = "Day " + Math.floor(d);
    $(".l-day span").textContent = t;
  };
  // Runs while the card or the chart is on screen. On phones the chart is below the card.
  const L = loop($(".l-one"), (dt) => {
    glow = Math.max(0, glow - dt * 1.5);
    zoom(dt);
    if (cur || done) {
      draw1();
      if (glow <= 0 && view === want()) L.stop();
      return;
    }
    const s = auto ? 11 : speed;
    now = Math.min(goal, now + dt * s);
    if (auto) {
      let l = C[0];
      for (const c of C) for (const q of c.log) if (q[0] <= now && q[0] >= (l.log.filter((x) => x[0] <= now).at(-1)?.[0] ?? 0)) l = c;
      if ($(".l-qn").textContent !== l.q || !$(".l-se").textContent) face(l);
    }
    if (now >= goal) arrive();
    else {
      draw1();
      if (!auto && !ends && speed !== 26) $(".l-ct").textContent = `Next card in ${span(goal - now)}`;
    }
  });

  /* ---- two: the same learner, two plans ---- */
  const f0 = $('[data-f="0"]'),
    f1 = $('[data-f="1"]'),
    cc = $(".l-cw canvas"),
    rg = $("input");
  let pick = -1,
    m = 1,
    E = 182,
    A,
    B,
    head = 0,
    pre = [null, null],
    used = false;
  rg.value = E;
  const END = () => E + AFTER,
    sim = () => {
      A = scheduled(m, 1);
      B = fixedPlan(m, E, upto(A, E), 1);
      pre = [null, null];
    };
  function field(cv, D, k) {
    const o = fitc(cv);
    if (!o) return;
    heads();
    const { g, W, H } = o,
      mob = innerWidth <= 860,
      ax = 22,
      LX = mob ? 44 : 50,
      X = (d) => LX + ((W - LX - 4) * d) / END(),
      lh = (H - ax) / N,
      key = [W, H, m, E].join();
    if (pre[k]?.key !== key) {
      const d = Math.min(2, devicePixelRatio || 1),
        b = document.createElement("canvas");
      b.width = W * d;
      b.height = H * d;
      const q = b.getContext("2d");
      q.scale(d, d);
      D.forEach((c, i) => {
        const yb = (i + 1) * lh - 1,
          h = lh - 1.6;
        for (let x = X(c.day); x < X(END()); x += 1) {
          const t = ((x - LX) / (W - LX - 4)) * END(),
            v = level(c, t, E, m);
          if (!v) continue;
          q.globalAlpha = (t >= E ? 0.55 : 1) * (0.28 + 0.72 * up(v));
          q.fillStyle = BLUE;
          q.fillRect(x, yb - Math.max(0.6, up(v) * h), 1.1, Math.max(0.6, up(v) * h));
        }
      });
      pre[k] = { key, b };
    }
    g.fillStyle = "#F3EDE4";
    g.fillRect(LX, 0, W - LX - 4, H - ax);
    const hx = X(Math.min(head, END()));
    if (hx > LX) {
      g.save();
      g.beginPath();
      g.rect(0, 0, hx, H);
      g.clip();
      g.drawImage(pre[k].b, 0, 0, W, H);
      g.restore();
    }
    if (pick >= 0) {
      g.fillStyle = "#F3EDE4";
      g.globalAlpha = 0.78;
      g.fillRect(LX, 0, W - LX - 4, pick * lh);
      g.fillRect(LX, (pick + 1) * lh, W - LX - 4, H - ax - (pick + 1) * lh);
      g.globalAlpha = 1;
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      g.strokeRect(LX, pick * lh - 1.5, W - LX - 4, lh + 2);
    }
    g.font = `500 ${mob ? 14 : 15}px ${F}`;
    g.fillStyle = SOFT;
    g.textAlign = "left";
    g.fillText("Easy", 0, 14);
    g.fillText("Hard", 0, H - ax - 3);
    g.fillText("Day 0", LX, H - 4);
    const ex = X(E);
    g.fillStyle = INK;
    g.fillRect(ex - 1, 0, 2, H - ax + 3);
    g.font = `700 ${mob ? 14 : 15}px ${F}`;
    g.textAlign = "center";
    g.fillText("Exam", Math.max(LX + 62, ex), H - 4);
    g.font = `500 ${mob ? 14 : 15}px ${F}`;
    g.fillStyle = SOFT;
    g.textAlign = "right";
    if (ex < W - (mob ? 100 : 120)) g.fillText("90 days on", W - 4, H - 4);
    if (head < END()) {
      g.fillStyle = INK;
      g.globalAlpha = 0.55;
      g.fillRect(hx - 1, 0, 2, H - ax);
      g.globalAlpha = 1;
    }
    cv.setAttribute(
      "aria-label",
      `${k ? "Fixed plan" : "Scheduler"}, one learner, 24 cards from easy to hard. The six hard cards get ${D.slice(18).reduce((a, c) => a + c.log.filter((l) => l[0] < E).length, 0)} reviews, the six easy cards ${D.slice(0, 6).reduce((a, c) => a + c.log.filter((l) => l[0] < E).length, 0)}.`,
    );
  }
  const sum = (c) => `${c.log.filter((l) => l[0] < Math.min(E, head + 0.5)).length} reviews, ${fmt(level(c, Math.min(head, E), E, m))}`,
    HS = root.querySelectorAll(".l-fd .l-hd span");
  function heads() {
    [A, B].forEach((D, k) => {
      const t = pick < 0 ? "" : sum(D[pick]);
      if (HS[k].textContent !== t) HS[k].textContent = t;
    });
  }
  const GX = 62;
  const at = () => {
    const c = cache[m],
      p = c.p[(E - EMIN) / STEP],
      o = {};
    for (const k in p) o[k] = p[k] / c.seed;
    return o;
  };
  function chart() {
    const o = fitc(cc);
    if (!o || !cache[m]?.seed) return;
    const { g, W, H } = o,
      c = cache[m],
      mob = innerWidth <= 860,
      X = (e) => GX + ((W - GX - 14) * (e - EMIN)) / (EMAX - EMIN),
      V = c.p.flatMap((p) => [p.a / c.seed, p.b / c.seed]),
      lo = Math.floor((Math.min(...V) - 0.01) * 20) / 20,
      Y = (v) => 16 + (H - 60) * (1 - (v - lo) / (1 - lo));
    g.font = `500 ${mob ? 14 : 15}px ${F}`;
    for (const v of [1, (1 + lo) / 2, lo]) {
      g.fillStyle = "#E6DDD1";
      g.fillRect(GX - 6, Y(v), W - GX + 6, 1);
      g.fillStyle = SOFT;
      g.textAlign = "left";
      g.fillText(+(v * 100).toFixed(1) + "%", 0, Y(v) + 5);
    }
    for (const [k, col, ds] of [
      ["b", "#5B6680", [5, 4]],
      ["a", BLUE, []],
    ]) {
      g.beginPath();
      c.p.forEach((p, i) => g.lineTo(X(EMIN + i * STEP), Y(p[k] / c.seed)));
      g.strokeStyle = col;
      g.lineWidth = 2.6;
      g.setLineDash(ds);
      g.lineJoin = "round";
      g.stroke();
      g.setLineDash([]);
    }
    const x = X(E),
      p = at();
    g.fillStyle = INK;
    g.fillRect(x - 1, 8, 2, H - 36);
    for (const [k, col] of [
      ["b", "#5B6680"],
      ["a", BLUE],
    ]) {
      g.beginPath();
      g.arc(x, Y(p[k]), 5.5, 0, 7);
      g.fillStyle = "#fff";
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = col;
      g.stroke();
    }
    cc.setAttribute("aria-label", `Exam on day ${E}: scheduler ${(p.a * 100).toFixed(1)}%, fixed plan ${(p.b * 100).toFixed(1)}%.`);
  }
  function result(say) {
    const p = at(),
      d = (p.a - p.b) * 100;
    $("[data-k=a]").textContent = (p.a * 100).toFixed(1) + "%";
    $("[data-k=b]").textContent = (p.b * 100).toFixed(1) + "%";
    const w = (x) =>
      Math.abs(x) < 0.5 ? "It is a tie" : `${x > 0 ? "The scheduler" : "The fixed plan"} is ahead by ${Math.abs(x).toFixed(1)} points`;
    $(".l-say").textContent =
      `${w(d)}${Math.abs(d) < 0.5 ? "" : " here"}. ${AFTER} days after the exam: ${fmt(p.la)} against ${fmt(p.lb)}.`;
    rg.setAttribute("aria-valuetext", `Day ${E}. Scheduler ${(p.a * 100).toFixed(1)}%, fixed plan ${(p.b * 100).toFixed(1)}%.`);
    if (say) tell($(".l-say").textContent);
  }
  // During the run each plan shows its own count; at the exam they are equal.
  const label = () => {
    const d = Math.min(head, E),
      a = upto(A, d + (head < E ? 0.5 : 0)),
      b = upto(B, d + (head < E ? 0.5 : 0));
    $(".l-day span").textContent = head >= E ? `${a} reviews each` : `${a} and ${b} reviews`;
  };
  const R = loop(f0, (dt) => {
    head = Math.min(END(), head + (dt * END()) / 6);
    field(f0, A, 0);
    field(f1, B, 1);
    day(head);
    label();
    if (head >= END()) {
      R.stop();
      $("[data-a=run]").textContent = "Replay";
      result(true);
    }
  });
  const play = () => {
      head = 0;
      $("[data-a=run]").textContent = "Pause";
      R.start();
    },
    rest = () => {
      R.stop();
      head = END();
      $("[data-a=run]").textContent = "Replay";
      field(f0, A, 0);
      field(f1, B, 1);
      day(head);
      label();
    };
  const calc = () =>
    curve(
      m,
      (c) => {
        if (mode === 1) {
          chart();
          result();
        }
      },
      flat,
    );
  function show(v) {
    mode = v;
    root.querySelectorAll(".l-seg button").forEach((b, i) => b.setAttribute("aria-pressed", i === v));
    $(".l-one").hidden = !!v;
    $(".l-two").hidden = !v;
    $(".l-re").hidden = !!v;
    $(".l-pick").hidden = !v;
    if (v) {
      L.stop();
      if (!A) sim();
      calc();
      if (flat || used) rest();
      else {
        used = true;
        play();
      }
    } else {
      R.stop();
      draw1();
      if (!cur && !done) L.start();
    }
  }
  let tm = 0;
  const soon = () => {
    clearTimeout(tm);
    tm = setTimeout(() => result(true), 400);
  };
  rg.oninput = () => {
    E = +rg.value;
    B = fixedPlan(m, E, upto(A, E), 1);
    rest();
    chart();
    result();
    soon();
  };
  $(".l-flip").addEventListener("click", () => {
    if (cur && !open) $("[data-a=flip]")?.click();
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.m) {
      show(+d.m);
      if (!b.isConnected || b.closest("[hidden]")) $(`.l-seg [data-m="${d.m}"]`).focus();
      return;
    }
    if (d.a === "flip") {
      open = true;
      card();
      tell(cur.a);
      $(".l-rt button").focus({ preventScroll: true });
      return;
    }
    if (d.a === "skip") {
      cur = null;
      const to = Math.min(365, now + 30);
      tell("30 days pass with no study.");
      goal = to;
      ends = to >= 365;
      speed = 26;
      glow = 0;
      if (flat) {
        now = goal;
        return arrive();
      }
      back = true;
      card();
      $(".l-ct").textContent = "A month with no study";
      L.start();
      return;
    }
    if (d.r) {
      answer(d.r);
      if (cur) $(".l-rt button").focus({ preventScroll: true });
      else back = true;
      return;
    }
    if (d.a === "again") {
      begin();
      tell("Started again.");
      return;
    }
    if (d.s) {
      m = +d.s;
      root.querySelectorAll("[data-s]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      sim();
      calc();
      rest();
      soon();
      return;
    }
    if (d.a === "run") {
      if (R.on) {
        R.stop();
        b.textContent = "Play";
      } else if (head >= END()) {
        flat ? rest() : play();
      } else if (!flat) {
        b.textContent = "Pause";
        R.start();
      }
    }
  });
  // Keyboard users keep their place: when the next card arrives, focus returns to its button.
  const mo = new MutationObserver(() => {
    if (back && cur) {
      back = false;
      const a = document.activeElement;
      if (a === document.body || root.contains(a)) $(".l-rt button")?.focus({ preventScroll: true });
    }
  });
  mo.observe($(".l-rt"), { childList: true });
  // Follow one card in both plans: choose it by name, or tap its row.
  const sl = $(".l-pick select"),
    follow = (i) => {
      pick = i;
      sl.value = i;
      heads();
      if (!R.on) {
        field(f0, A, 0);
        field(f1, B, 1);
      }
      if (i >= 0) tell(`${ALL[A[i].ord]} ${[A, B].map((D, k) => `${k ? "Fixed plan" : "Adaptive"}: ${sum(D[i])}`).join(". ")}`);
    };
  sl.onchange = () => follow(+sl.value);
  for (const cv of [f0, f1])
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect(),
        i = Math.floor((e.clientY - r.top) / ((r.height - 22) / N));
      if (i < N) follow(i === pick ? -1 : i);
    };
  new ResizeObserver(() => {
    if (mode) {
      field(f0, A, 0);
      field(f1, B, 1);
      chart();
    } else draw1();
  }).observe(root);
  begin();
  if (flat && new URLSearchParams(location.search).has("run")) show(1);
}
