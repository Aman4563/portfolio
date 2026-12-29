// The Bank-SMS test: the visitor reads an invented message by tapping it, then sees how nine readers did on the same one.
import css from "./sms.css?inline";
import { style } from "../style.js";
import { FIELDS, MESSAGES, PAYMENTS, TOOLS, full, mine, pieces } from "./sms-data.js";

const WAYS = { out: "Money out", in: "Money in", none: "No payment" },
  SAY = { r: ["✓", "right"], w: ["✕", "wrong"], i: ["✕", "made up"], m: ["–", "not found"], n: ["–", "never read by this tool"] },
  WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"],
  esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function mount(el, { flat } = {}) {
  style(css);
  // One entry for each message: the direction, then what was tapped for the amount, the account and the name.
  const state = MESSAGES.map(() => ({ said: [], done: false, skipped: false }));
  let at = 0;
  el.innerHTML = `<div class="d-sms${flat ? " s-still" : ""}">
 <div class="s-hdr"><h4>Read it yourself, then see what nine tools read</h4><div class="s-nav" role="group" aria-label="Messages">${MESSAGES.map((_, i) => `<button data-i="${i}" aria-label="Message ${i + 1}">${i + 1}</button>`).join("")}</div></div>
 <div class="s-two"><div class="s-left"><div class="s-ph"><p class="s-from"></p><p class="s-msg"></p></div><p class="s-en"></p><div class="s-ask" aria-live="polite"></div></div>
 <div class="s-right"><table><caption class="vh">What each reader made of this message</caption><thead><tr><th scope="col">Reader</th>${FIELDS.map((f) => `<th scope="col">${f}</th>`).join("")}<th scope="col" class="s-c">Of ${PAYMENTS}<span class="s-long"> payments</span></th></tr></thead><tbody>
 <tr class="s-me"><th scope="row">You</th>${FIELDS.map(() => "<td></td>").join("")}<td class="s-c"></td></tr>
 ${TOOLS.map((t) => `<tr><th scope="row">${t.name}<small>${t.kind}</small></th>${FIELDS.map(() => "<td></td>").join("")}<td class="s-c">${t.payments}</td></tr>`).join("")}</tbody></table></div></div>
 <p class="s-note">Every message is invented. An AI wrote them and their labels, and no person has checked the labels yet.</p>
</div>`;
  const root = el.firstElementChild,
    q = (s) => root.querySelector(s),
    qa = (s) => [...root.querySelectorAll(s)];

  const ask = (step, way) => ["", "Tap the amount.", "Tap the account.", way === "in" ? "Tap who the money came from." : "Tap who got the money."][step];
  function message() {
    const m = MESSAGES[at],
      { said, done } = state[at],
      picking = said.length > 0 && !done;
    q(".s-from").textContent = m.from;
    q(".s-msg").innerHTML = pieces(m.text)
      .map((p) => {
        if (!p.tap) return esc(p.t);
        // At the end the right answers are marked. Until then, what the visitor tapped.
        const f = done ? m.gold.findIndex((g, i) => i && g.includes(p.tap)) : said.indexOf(p.tap, 1);
        return `<button data-w="${esc(p.tap)}"${picking ? "" : " disabled"}${f > 0 ? ` class="s-f${f}"` : ""}>${esc(p.tap)}</button>`;
      })
      .join("");
    q(".s-en").textContent = m.english ? `In English: ${m.english}` : "";
  }
  function board() {
    const m = MESSAGES[at],
      { said, done, skipped } = state[at],
      reads = m.reads.split(" "),
      own = done && !skipped ? mine(m.gold, said) : "";
    qa("tbody tr").forEach((row, r) => {
      const read = r ? (done ? reads[r - 1] : "") : own;
      row.classList.toggle("s-all", !!read && full(read));
      [...row.querySelectorAll("td:not(.s-c)")].forEach((cell, c) => {
        const [sign, word] = SAY[read[c]] ?? ["", ""];
        cell.innerHTML = read ? `<i class="s-k s-${read[c]}" style="--d:${r * 70 + c * 35}ms" aria-hidden="true">${sign}</i><span class="vh">${word}</span>` : '<i class="s-k" aria-hidden="true"></i><span class="vh">not shown yet</span>';
      });
    });
    const read = state.map((s, i) => (s.done && !s.skipped ? full(mine(MESSAGES[i].gold, s.said)) : null)).filter((x) => x !== null);
    q(".s-me .s-c").textContent = read.length ? `${read.filter(Boolean).length} of ${read.length}` : "";
  }
  function panel() {
    const m = MESSAGES[at],
      { said, done, skipped } = state[at],
      box = q(".s-ask");
    if (done) {
      const got = m.reads.split(" ").filter(full).length,
        own = skipped ? "" : mine(m.gold, said),
        n = own.split("r").length - 1;
      box.innerHTML = `<p class="s-hd">${skipped ? "" : `${full(own) ? "You read it fully right." : `You got ${n} of 4.`} `}${WORDS[got]} of the nine tools ${got === 1 ? "does" : "do"}.</p><p>${m.why ? `${m.why} ` : ""}Right means all four fields.</p><div class="s-bt"><button class="s-main" data-next>${at < MESSAGES.length - 1 ? "Next message" : "Start again"}</button></div>`;
    } else if (!said.length) {
      box.innerHTML = `<p class="s-hd">Did money move?</p><div class="s-bt">${Object.entries(WAYS)
        .map(([k, t]) => `<button data-d="${k}">${t}</button>`)
        .join("")}<button class="s-skip" data-skip>Just show the tools</button></div>`;
    } else {
      box.innerHTML = `<p class="s-hd">${ask(said.length, said[0])}</p><div class="s-bt"><button data-w="">It isn’t there</button><button class="s-skip" data-back>Back</button></div>`;
    }
  }
  function draw() {
    qa("[data-i]").forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === at));
      b.classList.toggle("s-seen", state[i].done);
    });
    message();
    board();
    panel();
  }
  const finish = (skipped) => {
    Object.assign(state[at], { done: true, skipped });
    draw();
    q("[data-next]").focus({ preventScroll: true });
  };
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const s = state[at];
    if (b.dataset.i) {
      at = Number(b.dataset.i);
      return draw();
    }
    if ("skip" in b.dataset) return finish(true);
    if ("next" in b.dataset) {
      at = (at + 1) % MESSAGES.length;
      if (!at) state.forEach((x) => Object.assign(x, { said: [], done: false, skipped: false }));
      draw();
      return q("[data-d],[data-next]").focus({ preventScroll: true });
    }
    if ("back" in b.dataset) s.said.pop();
    else if (b.dataset.d) s.said = b.dataset.d === "none" ? ["none", null, null, null] : [b.dataset.d];
    else if ("w" in b.dataset) s.said.push(b.dataset.w || null);
    if (s.said.length === FIELDS.length) return finish(false);
    draw();
    // The button that was pressed is gone, so the keyboard goes on with the message.
    (q(".s-msg button:enabled") ?? q("[data-d]")).focus({ preventScroll: true });
  });
  draw();
}
