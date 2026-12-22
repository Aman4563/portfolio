// RBI rule finder: move the date and see which rules were in force, and the sentence that ended each one.
import css from "./rbi.css?inline";
import { style } from "../style.js";
import { RULES } from "./rbi-data.js";
import { EV, HI, LO, NAME, check, esc, event, iso, num, pending, say, search, shown, statusOn, isList } from "./engine.js";
import { chart, loop } from "./chart.js";

const QS = [
  ["Which digital lending rules applied on 1 June 2025?", "loan", "2025-06-01", "digital lending", "Digital lending"],
  ["Which digital lending rules applied on 1 January 2026?", "loan", "2026-01-01", "digital lending", "Digital lending"],
  ["Which credit card rules applied on 1 January 2024?", "card", "2024-01-01", "credit card", "Credit cards"],
  ["Which non-bank fraud rules applied on 1 March 2025?", "fraud", "2025-03-01", "NBFC fraud", "Non-bank fraud"],
];
export function answer(topic, on) {
  const T = RULES.filter((r) => r.topic === topic),
    S = T.map((r) => [r, statusOn(r, on).status]),
    live = S.filter((s) => s[1] === "in_force").map((s) => s[0]),
    un = S.filter((s) => s[1] === "unknown").map((s) => s[0]);
  return { T, live, un, pick: live[0] || un[0] || T.filter((r) => r.start <= on).at(-1) || T[0] };
}

const cutTitle = (t) => (t.length <= 68 ? t : t.slice(0, 66).replace(/[\s(,-]+\S*$/, "") + "…");
export function mount(el, { flat } = {}) {
  style(css);
  // Phones leave out the two wallet rules, so that the scene stays short.
  const RS = innerWidth < 640 ? RULES.filter((r) => r.topic !== "wallet") : RULES,
    ev = EV.filter((n) => RS.some((r) => num(r.start) === n || r.edges.some((e) => e.eff === iso(n))));
  el.innerHTML = `<div class="d-rbi${flat ? " r-flat" : ""}"><div class="r-qs" role="group" aria-label="Questions"><p class="r-ask">Which rules applied?</p>${QS.map((q, i) => `<button data-q="${i}" aria-pressed="false" aria-label="${q[0]}">${q[4]}<span>, </span><i>${say(q[2]).replace(/ /g, "\u00a0")}</i></button>`).join("")}<div class="r-ctl"><button data-a="play">Play</button><button data-a="next" class="r-q">Next change</button></div></div>
 <div class="r-ch"><div class="r-sv"></div><div class="r-ls" role="listbox" tabindex="0" aria-label="Rules. Use the up and down arrow keys."></div><input type="range" min="${LO}" max="${HI}" aria-label="Date"></div>
 <div class="r-pn"><div class="r-an"><p class="r-dt"></p><p class="r-st"></p><p class="r-ti"></p><p class="r-se"></p></div><div class="r-pf"><div class="r-hd"><p class="r-ph"></p><p class="r-vd"></p></div><p class="r-cl"></p><textarea rows="1" spellcheck="false" aria-label="RBI’s words. Edit them."></textarea></div><div class="r-bt"><button data-a="word">Change a word</button><button data-a="fake">Invent a quote</button><button data-a="back" class="r-q">Undo</button></div></div>
 <div class="r-ft"><p class="r-src">Source: Reserve Bank of India. Reproduced without modification; not endorsed by RBI.</p><p class="r-ev"></p></div><p class="r-sr" aria-live="polite"></p></div>`;
  const root = el.firstElementChild,
    $ = (q) => root.querySelector(q),
    ch = $(".r-ch"),
    rg = $("input"),
    ls = $(".r-ls"),
    ta = $("textarea"),
    C = chart($(".r-sv"), RS);
  let on = LO,
    sel = RS[2],
    q = null,
    edge = null,
    edited = false,
    drop = null,
    stop = null,
    tm = 0,
    verdict = null;
  ls.innerHTML = RS.map((r, i) => `<div role="option" id="rbo${i}" aria-selected="false"></div>`).join("");
  function fit() {
    C.lay();
    const b = C.box();
    if (!b.W) return;
    rg.style.top = b.TOP - 44 + "px";
    rg.style.left = b.X0 - 14 + "px";
    rg.style.width = b.X1 - b.X0 + 28 + "px";
    ls.style.top = b.TOP + "px";
    ls.style.height = RS.length * b.RH + "px";
    [...ls.children].forEach((o) => (o.style.height = b.RH + "px"));
  }
  // The box always grows to show the whole quote; only a very long text of the visitor's own scrolls.
  let gk = "";
  const grow = () => {
    const k = ta.value + ta.clientWidth;
    if (k === gk) return;
    gk = k;
    ta.style.height = "0px";
    const h = ta.scrollHeight,
      lh = parseFloat(getComputedStyle(ta).lineHeight),
      cap = Math.round(lh * (innerWidth > 860 ? 6 : 14)) + 14;
    ta.style.height = Math.min(h, cap) + "px";
    ta.style.overflowY = h > cap ? "auto" : "hidden";
  };
  // which piece of evidence belongs in the box: what ended the rule, or what will
  const proofOf = () => {
    const s = statusOn(sel, iso(on));
    return s.by || pending(sel, iso(on))[0] || null;
  };
  function box(force) {
    const e = proofOf();
    if (!force && e === edge && ta.dataset.r === sel.id) return;
    edge = e;
    ta.dataset.r = sel.id;
    edited = false;
    verdict = null;
    if (drop) {
      drop = null;
      C.set({ drop });
    }
    ta.value = e ? shown(e) : "";
    ta.placeholder = e ? "" : "Write a sentence that would end this rule.";
  }
  function paint() {
    const d = iso(on),
      s = statusOn(sel, d, drop);
    rg.value = on;
    rg.setAttribute("aria-valuetext", say(d));
    $(".r-dt").textContent = "On " + say(d);
    const st = $(".r-st");
    st.className = "r-st r-" + s.status;
    const np = drop && s.status === "in_force" && statusOn(sel, d).by === edge;
    st.classList.toggle("r-np", np);
    st.textContent = np ? "No proof" : NAME[s.status];
    $(".r-ti").innerHTML = `${esc(cutTitle(sel.title))}${sel.ref[0] ? ` <span>${esc(sel.ref[0])}</span>` : ""}`;
    let t = "";
    if (q) {
      const h = search(q[3])[0].r,
        hs = statusOn(h, d),
        A = answer(q[1], d);
      t = A.live.includes(h)
        ? `A plain word search finds the right rule on this date. It gives the same result on every other date too.`
        : `Word search puts “${esc(h.short)}” first: ${hs.status === "not_yet_effective" ? `not in force until ${say(h.start)}` : hs.status === "unknown" ? "its status is unknown" : `${NAME[hs.status].toLowerCase()} on ${say(hs.since)}`}.`;
      if (h !== sel) t += ` <button class="r-tx" data-s="${RS.indexOf(h)}">See the proof</button>`;
    } else if (s.status === "unknown") t = s.why;
    else if (s.status === "not_yet_effective")
      t = sel.issued <= d ? `Issued on ${say(sel.issued)}. It starts on ${say(sel.start)}.` : `It starts on ${say(sel.start)}.`;
    else if (s.by && !drop) t = s.by.src === "rbi:nt:13170" ? "RBI does not state what replaced it." : "";
    if (q && s.status === "unknown") t = s.why + " " + t;
    $(".r-se").innerHTML = t;
    $(".r-ev").textContent = event(on, RS, drop);
    const ph = $(".r-ph"),
      cl = $(".r-cl"),
      e = edge,
      by = e && (e.ref[0] || "RBI’s own list");
    const now = e && (e.eff ? e.eff <= d : true);
    ph.innerHTML = !e
      ? edited
        ? "Your version"
        : "No ending is stated in these records. Try to invent one."
      : `${edited ? "Your version" : `${s.status === "unknown" ? "What RBI says" : now ? "The proof" : `Ends ${say(e.eff)}`} <span>${esc(by)}</span>`}`;
    cl.textContent = e?.clause ? `“${e.clause}”` : e && isList(e) ? e.quote.slice(0, e.quote.indexOf(" | ")) : "";
    cl.hidden = !cl.textContent || edited;
    const v = $(".r-vd"),
      c = edited ? check(sel, edge, ta.value) : e ? { ok: true, msg: "Matches word for word." } : { msg: "" };
    let m = c.msg;
    if ((edited && !c.ok && !c.empty) || (edited && c.empty && e)) {
      let z = "The rule stays in force.";
      if (e) {
        const a = statusOn(sel, d, drop),
          was = statusOn(sel, d);
        z = "The link is dropped.";
        if (was.by === e)
          z +=
            a.status === "in_force"
              ? " Nothing else here ends this rule."
              : a.by
                ? ` Another notice still ends it, on ${say(a.since)}.`
                : "";
        else z += " The rule was in force on this date anyway.";
      } else if (s.status !== "in_force") z = "";
      $(".r-se").textContent = z;
    }
    if (m !== verdict) {
      verdict = m;
      v.textContent = m;
      v.className = "r-vd " + (c.ok ? "r-ok" : m ? "r-no" : "");
    }
    $("[data-a=back]").disabled = !edited;
    $("[data-a=word]").hidden = !e;
    ta.classList.toggle("r-bad", edited && !c.ok && !!m);
    grow();
    const i = RS.indexOf(sel);
    [...ls.children].forEach((o, n) => {
      o.setAttribute("aria-selected", n === i);
      if (n === i) o.setAttribute("aria-label", `${sel.short}. ${NAME[s.status]} on ${say(d)}`);
      else o.setAttribute("aria-label", RS[n].short);
    });
    ls.setAttribute("aria-activedescendant", "rbo" + i);
  }
  const tell = () => {
    clearTimeout(tm);
    tm = setTimeout(() => {
      $(".r-sr").textContent = `${say(iso(on))}. ${sel.short}: ${NAME[statusOn(sel, iso(on), drop).status]}. ${$(".r-vd").textContent}`;
    }, 350);
  };
  const go = (n, o = {}) => {
    on = Math.min(HI, Math.max(LO, n));
    box(o.force);
    C.set({ on, sel, topic: q?.[1] || null });
    paint();
    if (!o.quiet) tell();
  };
  const L = loop(ch, (dt) => {
    const t = stop ?? HI;
    go(Math.min(t, on + Math.max(1, Math.round(dt * (stop ? 760 : 560)))), { quiet: true });
    if (on >= t) halt();
  });
  function halt() {
    L.stop();
    stop = null;
    $("[data-a=play]").textContent = "Play";
    if (ask !== null) {
      const i = ask;
      ask = null;
      question(i);
    } else tell();
  }
  let ask = null;
  const play = () => {
      if (on >= HI) on = LO;
      q = null;
      press();
      $("[data-a=play]").textContent = "Pause";
      L.start();
    },
    press = () => root.querySelectorAll("[data-q]").forEach((b, i) => b.setAttribute("aria-pressed", !!q && QS[i] === q));
  const free = () => {
    ask = null;
    stop = null;
    if (L.on) {
      L.stop();
      $("[data-a=play]").textContent = "Play";
    }
  };
  function question(i) {
    free();
    q = QS[i];
    press();
    const n = num(q[2]);
    sel = answer(q[1], q[2]).pick;
    if (flat || Math.abs(n - on) < 2) return go(n, { force: true });
    const a = on,
      t0 = performance.now();
    cancelAnimationFrame(question.r);
    (function f(t) {
      const k = Math.min(1, Math.max(0, (t - t0) / 650)),
        m = 1 - (1 - k) ** 3;
      if (q !== QS[i]) return;
      go(Math.round(a + (n - a) * m), { quiet: k < 1, force: k === 1 });
      if (k < 1) question.r = requestAnimationFrame(f);
    })(t0);
  }
  const redo = () => {
    edited = true;
    const c = check(sel, edge, ta.value),
      was = !!drop;
    drop = edge && !c.ok ? new Set([edge.id]) : null;
    if (was !== !!drop || drop) C.set({ drop, cut: drop && edge.id });
    paint();
    tell();
  };
  let wn = 0;
  const SW = [
    [/\bwithdrawn\b/, "amended"],
    [/\bLending\b/, "Banking"],
    [/\bsupersede\b/, "support"],
    [/\bCredit Card\b/, "Gift Card"],
    [/\bPrepaid\b/, "Postpaid"],
    [/\bFraud Risk\b/, "Credit Risk"],
    [/\b(20[12]\d)\b/, (m) => +m + 1],
    [/\brepealed\b/, "renewed"],
    [/\bDirections\b/, "Suggestions"],
    [/\bGuidelines\b/, "Notes"],
    [/\bInstruments\b/, "Services"],
  ];
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const a = b.dataset.a;
    if (b.dataset.q) return question(+b.dataset.q);
    if (b.dataset.s) {
      free();
      q = null;
      press();
      sel = RS[+b.dataset.s];
      go(on, { force: true });
      ls.focus({ preventScroll: true });
      return;
    }
    if (a === "play")
      return L.on ? (free(), tell()) : flat ? ((q = null), press(), go(on >= HI ? LO : (ev.find((n) => n > on) ?? HI))) : play();
    if (a === "next") {
      free();
      q = null;
      press();
      const n = ev.find((n) => n > on) ?? ev[0],
        r = RS.find((r) => r.edges.some((e) => e.eff === iso(n) && statusOn(r, iso(n)).by === e)) || RS.find((r) => r.start === iso(n));
      if (r) sel = r;
      return go(n, { force: true });
    }
    free();
    if (a === "word") {
      if (!edge) return ta.focus();
      const src = shown(edge),
        A = SW.filter(([x]) => x.test(src));
      const [x, y] = A[wn++ % A.length];
      ta.value = src.replace(x, y);
      redo();
      const at = src.search(x) / Math.max(1, src.length);
      ta.scrollTop = Math.max(0, at * ta.scrollHeight - ta.clientHeight / 2);
    }
    if (a === "fake") {
      ta.value = `${sel.short.replace(/, \d+$/, "")} shall stand withdrawn from ${say(iso(on))}.`;
      redo();
    }
    if (a === "back") {
      go(on, { force: true });
      $("[data-a=word]").focus({ preventScroll: true });
    }
  });
  ta.oninput = () => {
    free();
    redo();
  };
  rg.oninput = () => {
    free();
    q && ((q = null), press());
    go(+rg.value);
  };
  rg.onkeydown = (e) => {
    const d = { PageUp: 365, PageDown: -365, ArrowRight: 7, ArrowUp: 7, ArrowLeft: -7, ArrowDown: -7 }[e.key];
    if (d) {
      e.preventDefault();
      free();
      q = null;
      press();
      go(on + d);
    }
  };
  ls.onkeydown = (e) => {
    const i = RS.indexOf(sel),
      n = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: RS.length - 1 }[e.key];
    if (n !== undefined) {
      e.preventDefault();
      free();
      q = null;
      press();
      sel = RS[Math.max(0, Math.min(RS.length - 1, n))];
      go(on, { force: true });
    }
  };
  // Drag anywhere on the bars to move the date; tap a rule to pick it on the day you tapped.
  let dn = null;
  ch.addEventListener("pointerdown", (e) => {
    if (e.target === rg || e.button || e.target.closest("button")) return;
    const r = ch.getBoundingClientRect();
    dn = { x: e.clientX, y: e.clientY - r.top, l: r.left, mv: false, t: e.pointerType };
  });
  ch.addEventListener("pointermove", (e) => {
    if (!dn) return;
    if (!dn.mv && Math.abs(e.clientX - dn.x) > 5) {
      dn.mv = true;
      try {
        ch.setPointerCapture(e.pointerId);
      } catch {}
      free();
      q = null;
      press();
    }
    if (dn.mv) go(C.at(e.clientX - dn.l));
  });
  const up = (e) => {
    if (!dn) return;
    const p = dn;
    dn = null;
    if (p.mv || e.type === "pointercancel") return;
    const i = C.row(p.y),
      b = C.box(),
      px = e.clientX - p.l;
    if (!RS[i]) return;
    free();
    q = null;
    press();
    sel = RS[i];
    go(px >= b.X0 && px <= b.X1 && !(b.mob && (p.y - b.TOP) % b.RH < 18) ? C.at(px) : on, { force: true });
  };
  ch.addEventListener("pointerup", up);
  ch.addEventListener("pointercancel", up);
  fit();
  new ResizeObserver(() => {
    fit();
    grow();
  }).observe(ch);
  document.fonts?.ready.then(() => {
    gk = "";
    grow();
  });
  if (flat) {
    q = QS[0];
    press();
    sel = answer(q[1], q[2]).pick;
    go(num(q[2]), { force: true });
  } else {
    ask = 0;
    stop = num(QS[0][2]);
    go(num("2020-06-01"), { force: true, quiet: true });
    $("[data-a=play]").textContent = "Pause";
    L.start();
  }
}
