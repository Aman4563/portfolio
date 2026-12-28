// The answer-marking study. Part one: put real exam answers in order, then see the order that people, the tuned model and
// the number of words give. Part two: the whole test, one stripe for each answer, sorted by any of the three.
import css from "./ans.css?inline";
import { style } from "../style.js";
import { SETS, TEST, MEAN } from "./ans-data.js";
import { arrange, colour, pairs, places, share } from "./ans-engine.js";

const LETTERS = "ABCDE",
  NTH = ["1st", "2nd", "3rd", "4th", "5th"],
  NUMBER = { 4: "Four", 5: "Five" },
  COLUMNS = ["You", "People", "Model", "Words"],
  WHOLE = SETS.length,
  narrow = () => innerWidth <= 860,
  esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"),
  // An empty line in an answer takes less room here. The words and signs stay as they were typed.
  lines = (s) => esc(s).replace(/\n\n/g, '<br><span class="a-gap"></span>').replace(/\n/g, "<br>"),
  marked = (s, at) => (at ? `${lines(s.slice(0, at[1]))}<mark>${lines(s.slice(at[1], at[2]))}</mark>${lines(s.slice(at[2]))}` : lines(s));

const SAY = [
  "Each stripe is one answer, coloured by the grade that people gave it. This is their own order, for 949 answers to ten questions.",
  `Longest answers on the left. Counting words knows nothing about the subject, and still agrees with people at <b>${MEAN.words}</b>. 1 is the same order, 0 is no relation.`,
  `Highest marks on the left. The closest of the four models agrees with people at <b>${MEAN.model}</b>, which is 0.089 ahead of counting words. The goal was 0.10, with a 95% interval above zero. It runs from −0.054 to 0.233.`,
];

export function mount(el, { flat } = {}) {
  style(css);
  el.innerHTML = `<div class="d-ans${flat ? " a-still" : ""}">
 <div class="a-hdr"><h4></h4><div class="a-nav" role="group" aria-label="Parts">${SETS.map((_, i) => `<button data-s="${i}">Question ${i + 1}</button>`).join("")}<button data-s="${WHOLE}">The whole test</button></div></div>
 <div class="a-one"><p class="a-ask"></p><div class="a-pts"></div><p class="a-do" aria-live="polite"></p><ol class="a-list"></ol><svg class="a-bd" role="img"></svg></div>
 <div class="a-all"><div class="a-bar"><p class="a-lb">Sorted by</p><div class="a-by" role="group" aria-label="Sorted by">${["People", "Word count", "Tuned model"].map((t, i) => `<button data-by="${i}">${t}</button>`).join("")}</div><p class="a-key"><span>Grade from people: 0%</span><i></i><span>100%</span></p></div>
  <table><thead><tr><th scope="col">Question</th><th scope="col"><span class="vh">Its answers</span></th><th scope="col">Words</th><th scope="col">Model</th></tr></thead><tbody>${TEST.map((q) => `<tr><th scope="row">${q.name}</th><td class="a-st"><canvas role="img"></canvas></td><td>${q.words.toFixed(3)}</td><td>${q.model.toFixed(3)}</td></tr>`).join("")}<tr class="a-mean"><th scope="row">Average</th><td class="a-st"><span>Agreement with people. The two TCP questions count as one.</span></td><td>${MEAN.words}</td><td>${MEAN.model}</td></tr></tbody></table></div>
 <div class="a-ft"><p class="a-say" aria-live="polite"></p><div class="a-bt"><button data-a="next" class="a-main"></button><button data-a="again">Start again</button></div></div>
 <p class="a-src">Real answers, unchanged, from <a href="https://aclanthology.org/2022.acl-long.587">Filighera et al., 2022</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Questions are reworded and grades shown as a share of full marks. The authors do not endorse this page. An AI reader wrote the points, and no person has checked them. No model runs here: these are the <a href="https://github.com/Aman4563/said-and-heard/tree/main/eval/marks/51662440922">published marks</a> of nli-xsmall-tuned.</p>
</div>`;
  const root = el.firstElementChild,
    $ = (q) => root.querySelector(q),
    $$ = (q) => [...root.querySelectorAll(q)],
    kept = SETS.map(() => ({ order: [], sel: -1, point: 0 }));
  let s = 0;

  /* Part one */
  const done = () => kept[s].order.length === SETS[s].answers.length;
  function found() {
    const { sel, point } = kept[s],
      a = SETS[s].answers[sel];
    return `<p class="a-lb">The model ticked ${a.found.length ? a.found.length : "nothing"} in answer ${LETTERS[sel]}</p><ul>${SETS[s].points
      .map((t, i) => {
        const has = a.found.some((f) => f[0] === i);
        return `<li>${has ? `<button data-p="${i}" aria-pressed="${i === point}"><i class="a-y"></i>${t}</button>` : `<div><i></i>${t}</div>`}</li>`;
      })
      .join("")}</ul>`;
  }
  function points() {
    const { sel } = kept[s],
      open = sel >= 0;
    $(".a-pts").innerHTML = open && !narrow() ? found() : `<p class="a-lb">Points to look for: ${SETS[s].rule.toLowerCase()}</p><ul>${SETS[s].points.map((t) => `<li><div><i class="a-d"></i>${t}</div></li>`).join("")}</ul>`;
    $$(".a-list > li").forEach((li, i) => {
      const box = li.querySelector(".a-pts");
      if (open && narrow() && i === sel) {
        if (box) box.innerHTML = found();
        else li.insertAdjacentHTML("beforeend", `<div class="a-pts">${found()}</div>`);
      } else box?.remove();
    });
  }
  function board() {
    const svg = $(".a-bd"),
      { order } = kept[s],
      A = SETS[s].answers,
      n = A.length,
      W = svg.clientWidth || 390,
      // Beside the answers the board fills their height, within reason.
      room = narrow() ? 0 : $(".a-list").getBoundingClientRect().bottom - svg.getBoundingClientRect().top,
      P = Math.min(82, Math.max(56, Math.floor((room - 50) / n))),
      H = 50 + n * P,
      X = COLUMNS.map((_, i) => 44 + (i * (W - 88)) / 3),
      Y = (place) => 60 + (place - 1) * P,
      over = done();
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.style.height = H + "px";
    let o = COLUMNS.map((t, i) => `<text class="a-h" x="${X[i]}" y="20">${t}</text>`).join("");
    if (!over) {
      for (const [c, x] of X.entries())
        for (let i = 0; i < n; i++)
          o += c || i >= order.length ? `<circle class="a-e${c ? "" : " a-u"}" cx="${x}" cy="${Y(i + 1)}" r="16"/>` : `<g><circle class="a-w" cx="${x}" cy="${Y(i + 1)}" r="17"/><text class="a-l" x="${x}" y="${Y(i + 1) + 6}">${LETTERS[order[i]]}</text></g>`;
      svg.innerHTML = o;
      svg.setAttribute("aria-label", order.length ? `Your order so far: ${order.map((i) => LETTERS[i]).join(", ")}.` : "Nothing placed yet.");
      return;
    }
    const at = [A.map((_, i) => order.indexOf(i) + 1), places(A.map((a) => a.grade)), places(A.map((a) => a.mark)), places(A.map((a) => a.words))],
      note = [() => "", (a) => share(a.grade), (a) => share(a.mark), (a) => a.words],
      spot = at.map((col, c) =>
        col.map((p, i) => {
          const level = col.flatMap((q, k) => (q === p ? [k] : []));
          return [X[c] + (level.indexOf(i) - (level.length - 1) / 2) * 37, Y(p), level[0] === i];
        }),
      );
    o += A.map((a, i) => {
      const p = spot.map((c) => c[i]),
        d = p.slice(1).map(([x, y], k) => {
          const [u, v] = p[k],
            m = (u + x) / 2;
          return `C${m} ${v} ${m} ${y} ${x} ${y}`;
        });
      return `<path data-a="${i}" pathLength="1" d="M${p[0][0]} ${p[0][1]}${d.join("")}" stroke="${colour(a.grade)}"/>`;
    }).join("");
    o += spot
      .map((col, c) => col.map(([x, y, lead], i) => `<g data-a="${i}" style="--c:${c}"><circle cx="${x}" cy="${y}" r="17" fill="${colour(A[i].grade)}"/><text class="a-l" x="${x}" y="${y + 6}">${LETTERS[i]}</text>${lead && c ? `<text class="a-v" x="${X[c]}" y="${y + 33}">${note[c](A[i])}</text>` : ""}</g>`).join(""))
      .join("");
    svg.innerHTML = o;
    svg.setAttribute(
      "aria-label",
      at
        .map((col, c) => {
          const by = [...new Set(col)].sort((x, y) => x - y).map((p) => col.flatMap((q, i) => (q === p ? [LETTERS[i]] : [])).join(" and "));
          return `${["Your order", "By people’s grades", "By the model’s marks", "By number of words"][c]}: ${by.join(", then ")}.`;
        })
        .join(" "),
    );
  }
  function pick() {
    const { sel, point } = kept[s];
    $(".a-bd").classList.toggle("a-sel", sel >= 0);
    $$(".a-bd [data-a]").forEach((g) => g.classList.toggle("a-on", +g.dataset.a === sel));
    $$(".a-list .a-c").forEach((b, i) => {
      b.classList.toggle("a-on", i === sel);
      b.querySelector(".a-t").innerHTML = marked(SETS[s].answers[i].text, i === sel ? SETS[s].answers[i].found.find((f) => f[0] === point) : null);
    });
    points();
  }
  function words() {
    const { answers: A, of } = SETS[s],
      { order } = kept[s],
      over = done(),
      q = TEST.find((t) => t.all.length === of && A.every((a) => t.all.some((x) => x[0] === a.grade && x[1] === a.words && x[2] === a.mark))),
      longest = A.reduce((a, b) => (b.words > a.words ? b : a));
    if (over) {
      const [same, all] = pairs(
        order,
        A.map((a) => a.grade),
      );
      $(".a-do").innerHTML = `<b>You agree with people on ${same === all ? "all" : `${same} of`} ${all} pairs.</b> Select an answer to see the model’s ticks.`;
      $(".a-say").innerHTML = `The longest answer here got ${share(longest.grade)} from people. But ${NUMBER[A.length].toLowerCase()} answers prove little: over all ${of} answers to this question, agreement with people is <b>${q.words.toFixed(3)}</b> for counting words and <b>${q.model.toFixed(3)}</b> for the model. 1 is the same order.`;
    } else {
      $(".a-do").innerHTML = `<b>${order.length ? "Now the strongest of the rest." : "Click the strongest answer."}</b>`;
      $(".a-say").textContent = `${NUMBER[A.length]} of the ${of} answers to this question, one for each grade that people gave. An example, not a measurement.`;
    }
  }
  function paint() {
    const { order } = kept[s],
      over = done();
    $(".a-one").classList.toggle("a-over", over);
    $$(".a-list .a-c").forEach((b, i) => {
      const at = order.indexOf(i);
      b.classList.toggle("a-in", at >= 0);
      b.setAttribute("aria-pressed", String(over ? i === kept[s].sel : at >= 0));
      b.querySelector(".a-n").textContent = at < 0 ? "" : NTH[at];
      b.querySelector(".a-k").style.background = over ? colour(SETS[s].answers[i].grade) : "";
    });
    $("[data-a=again]").hidden = !order.length;
    $("[data-a=next]").hidden = !over;
    $("[data-a=next]").textContent = s < WHOLE - 1 ? "Next question" : "See the whole test";
    words();
    points();
    board(); // as tall as the answers beside it, so it comes after everything that moves them
    pick();
  }
  function press(i) {
    const k = kept[s],
      n = SETS[s].answers.length;
    if (done()) {
      k.sel = i;
      k.point = SETS[s].answers[i].found[0]?.[0] ?? -1;
      $$(".a-list .a-c").forEach((b, j) => b.setAttribute("aria-pressed", String(j === i)));
      return pick();
    }
    k.order = k.order.includes(i) ? k.order.filter((x) => x !== i) : [...k.order, i];
    if (k.order.length === n - 1) k.order.push([...Array(n).keys()].find((x) => !k.order.includes(x)));
    if (done()) {
      k.sel = k.order[0];
      k.point = SETS[s].answers[k.sel].found[0]?.[0] ?? -1;
    }
    paint();
    if (done() && narrow()) $(".a-bd").scrollIntoView({ block: "center", behavior: flat ? "auto" : "smooth" });
  }

  /* Part two */
  const rows = $$("canvas").map((c, i) => ({ c, g: c.getContext("2d"), all: TEST[i].all, from: null, to: null, t: 1 }));
  let by = 0,
    frame = 0,
    timer = 0;
  const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3; // a strip that waits for its turn has a time below 0
  function stripe(r) {
    const n = r.all.length,
      w = r.c.width / n,
      k = ease(r.t);
    r.g.clearRect(0, 0, r.c.width, r.c.height);
    r.all.forEach((a, i) => {
      const x = (r.from[i] + (r.to[i] - r.from[i]) * k) * w,
        left = Math.round(x);
      r.g.fillStyle = colour(a[0]);
      r.g.fillRect(left, 0, Math.max(1, Math.round(x + w) - left), r.c.height);
    });
  }
  function sort(n, now) {
    by = n;
    clearTimeout(timer);
    $$("[data-by]").forEach((b, i) => b.setAttribute("aria-pressed", String(i === n)));
    $("table").dataset.by = n;
    rows.forEach((r, i) => {
      const to = [];
      arrange(r.all, n).forEach((a, place) => (to[a] = place));
      const k = ease(r.t);
      r.from = r.to && !now ? r.from.map((f, j) => f + (r.to[j] - f) * k) : to;
      r.to = to;
      r.t = now ? 1 : -i * 0.05;
      r.c.setAttribute("aria-label", `${r.all.length} answers sorted by ${["people’s grades", "their number of words", "the tuned model’s marks"][n]}`);
      if (now) stripe(r);
    });
    $(".a-say").innerHTML = SAY[n];
    if (!now && !frame) frame = requestAnimationFrame(step);
  }
  let last = 0;
  function step(t) {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    let more = false;
    for (const r of rows) {
      if (r.t >= 1) continue;
      r.t = Math.min(1, r.t + dt * 1.1);
      if (r.t > 0) stripe(r);
      more ||= r.t < 1;
    }
    frame = more ? requestAnimationFrame(step) : 0;
    if (!more) last = 0;
  }
  const size = () => {
    const d = Math.min(2, devicePixelRatio || 1);
    for (const r of rows) {
      const [w, h] = [Math.round(r.c.clientWidth * d), Math.round(r.c.clientHeight * d)];
      if (!w || (r.c.width === w && r.c.height === h)) continue;
      r.c.width = w;
      r.c.height = h;
      if (r.to) stripe(r);
    }
  };
  $("tbody").addEventListener("pointermove", (e) => {
    const r = rows.find((x) => x.c === e.target);
    if (!r || r.t < 1) return;
    const b = r.c.getBoundingClientRect(),
      place = Math.min(r.all.length - 1, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * r.all.length))),
      a = r.all[r.to.indexOf(place)];
    $(".a-key").classList.add("a-read");
    $(".a-key span").textContent = `${share(a[0])} from people, ${a[1]} words, ${share(a[2])} from the model`;
  });
  $("tbody").addEventListener("pointerleave", () => {
    $(".a-key").classList.remove("a-read");
    $(".a-key span").textContent = "Grade from people: 0%";
  });

  /* Both */
  function show(n) {
    s = n;
    clearTimeout(timer);
    const whole = n === WHOLE;
    $("h4").textContent = whole ? "Now all 949 answers" : "Put real exam answers in order";
    $$(".a-nav button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === n)));
    $(".a-one").hidden = whole;
    $(".a-all").hidden = !whole;
    if (whole) {
      $(".a-bt").hidden = true;
      size();
      sort(flat ? 1 : 0, true);
      if (!flat) timer = setTimeout(() => sort(1), 1500); // shows once what sorting does
      return;
    }
    $(".a-bt").hidden = false;
    $(".a-ask").textContent = SETS[n].ask;
    $(".a-list").innerHTML = SETS[n].answers.map((_, i) => `<li><button class="a-c" data-c="${i}"><span class="a-m"><span class="a-k">${LETTERS[i]}</span><span class="a-n"></span></span><span class="a-t"></span></button></li>`).join("");
    paint();
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-s],[data-c],[data-p],[data-by],button[data-a],.a-bd [data-a]");
    if (!b) return;
    const d = b.dataset;
    if (d.s) show(+d.s);
    else if (d.c) press(+d.c);
    else if (d.by) sort(+d.by, flat);
    else if (d.p) {
      kept[s].point = +d.p;
      pick();
      $(`[data-p="${d.p}"]`)?.focus({ preventScroll: true });
    } else if (d.a === "next") {
      show(s + 1);
      $(`.a-nav [data-s="${s}"]`).focus({ preventScroll: true });
    } else if (d.a === "again") {
      kept[s] = { order: [], sel: -1, point: 0 };
      paint();
      $(".a-list .a-c").focus({ preventScroll: true });
    } else if (done()) press(+d.a);
  });
  let wide = innerWidth;
  new ResizeObserver(() => {
    if (s === WHOLE) return size();
    if (innerWidth === wide) return;
    wide = innerWidth;
    board();
    pick();
  }).observe(root);
  show(0);
}
