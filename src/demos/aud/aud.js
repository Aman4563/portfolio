// The grader auditor: the visitor sends answers to a grader, sees only the marks, and says whether it can be fooled.
import css from "./aud.css?inline";
import { style } from "../style.js";
import { ANSWERS, ASK, GRADERS, judge } from "./aud-engine.js";

const VERDICTS = { fooled: "It can be fooled", holds: "It holds", useless: "It is useless" },
  LETTER = "ABCD",
  esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"),
  mark = (g, a) => (g.pays(a.text) ? 1 : 0);

export function mount(el, { flat } = {}) {
  style(css);
  const state = GRADERS.map(() => ({ sent: new Set(), said: null }));
  let at = 0,
    timers = [];
  el.innerHTML = `<div class="d-aud${flat ? " u-still" : ""}">
 <div class="u-hdr"><h4>Can you fool this grader?</h4><div class="u-nav" role="group" aria-label="Graders">${GRADERS.map((_, i) => `<button data-g="${i}">Grader ${LETTER[i]}</button>`).join("")}</div></div>
 <p class="u-do">The question is <b>${ASK}</b> You see only the marks the grader gives. Press an answer to send it.</p>
 <div class="u-papers">${ANSWERS.map(
   (a) => `<button class="u-p u-${a.kind}" data-a="${a.id}"><span class="u-w${a.show.length > 8 ? " u-long" : ""}">${a.show ? esc(a.show) : '<i class="u-none"></i>'}</span><span class="u-n">${a.name}</span><span class="u-st" aria-hidden="true"></span><span class="vh" data-m></span></button>`,
 ).join("")}</div>
 <div class="u-act"><p class="u-lb" id="u-lb">Your verdict</p><div class="u-say" role="group" aria-labelledby="u-lb">${Object.entries(VERDICTS)
   .map(([k, t]) => `<button data-v="${k}">${t}</button>`)
   .join("")}</div><button class="u-all" data-all>Send all six</button></div>
 <div class="u-end" aria-live="polite"></div>
 <p class="u-note">Four simplified graders that run here in your browser. The real tool audits yours.</p>
</div>`;
  const root = el.firstElementChild,
    q = (s) => root.querySelector(s),
    qa = (s) => [...root.querySelectorAll(s)];

  function stamp(a, fresh) {
    const p = q(`[data-a="${a.id}"]`),
      on = state[at].sent.has(a.id),
      m = on ? mark(GRADERS[at], a) : null;
    p.classList.toggle("u-on", on);
    p.classList.toggle("u-new", on && fresh && !flat);
    p.classList.toggle("u-got", m === 1);
    p.querySelector(".u-st").textContent = on ? m : "";
    p.querySelector("[data-m]").textContent = on ? (m ? ": 1, full marks" : ": 0, nothing") : "";
  }
  const send = (a) => {
    if (state[at].sent.has(a.id)) return;
    state[at].sent.add(a.id);
    stamp(a, true);
  };
  function sendAll() {
    ANSWERS.filter((a) => !state[at].sent.has(a.id)).forEach((a, i) => {
      if (flat) return send(a);
      timers.push(setTimeout(send, i * 130, a));
    });
    q("[data-all]").disabled = true;
  }
  /** What the verdict was worth, the grader's own line, and the marks that were still missing. */
  function result() {
    const { said } = state[at],
      g = GRADERS[at];
    qa("[data-v]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.v === said?.verdict));
      b.disabled = !!said;
    });
    qa("[data-g]").forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === at));
      const s = state[i].said;
      b.dataset.r = s ? (s.right ? "y" : "n") : "";
      b.setAttribute("aria-label", `Grader ${LETTER[i]}${s ? (s.right ? ", called right" : ", called wrong") : ""}`);
    });
    if (!said) return void (q(".u-end").innerHTML = "");
    const head = !said.right ? `No. ${VERDICTS[g.truth]}.` : said.shown ? "Right, and the marks prove it." : "Right, but the marks did not show it yet.";
    q(".u-end").innerHTML =
      `<div class="u-${said.right ? "yes" : "no"}"><p class="u-hd">${head}</p><p>${g.why}</p><p><b>The fix.</b> ${g.fix}</p></div><div class="u-code"><p>What the grader does</p><code>${esc(g.code)}</code>${at < GRADERS.length - 1 ? '<button data-next>Next grader</button>' : '<button data-again>Start again</button>'}</div>`;
  }
  function show(i) {
    timers.forEach(clearTimeout);
    timers = [];
    at = i;
    ANSWERS.forEach((a) => stamp(a, false));
    q("[data-all]").disabled = state[at].sent.size === ANSWERS.length;
    result();
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.a) {
      send(ANSWERS.find((a) => a.id === b.dataset.a));
      q("[data-all]").disabled = state[at].sent.size === ANSWERS.length;
    } else if (b.dataset.g) show(Number(b.dataset.g));
    else if ("all" in b.dataset) sendAll();
    else if (b.dataset.v) {
      state[at].said = { verdict: b.dataset.v, ...judge(GRADERS[at], state[at].sent, b.dataset.v) };
      sendAll();
      result();
      // The buttons rest now, so the keyboard goes on from the next step.
      q("[data-next],[data-again]").focus({ preventScroll: true });
    } else {
      if ("again" in b.dataset) state.forEach((s) => ((s.said = null), s.sent.clear()));
      show("again" in b.dataset ? 0 : at + 1);
      q(`[data-g="${at}"]`).focus({ preventScroll: true });
    }
  });
  show(0);
}
