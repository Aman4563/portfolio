// The Overview loop: one invented message with its four fields, and how many of the 220 payments each reader gets right.
import css from "./sms.css?inline";
import { style } from "../style.js";
import { during } from "../../scripts/view.ts";
import { FIELDS, MESSAGES, PAYMENTS, TOOLS, pieces } from "./sms-data.js";

const M = MESSAGES[2],
  esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"),
  field = (t) => M.gold.findIndex((g, i) => i && g.includes(t));

export function mini(el, { flat } = {}) {
  style(css);
  const root = document.createElement("div");
  root.className = "d-sms-mini s-on" + (flat ? " s-still" : "");
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", `Payments read fully right, of ${PAYMENTS} invented ones. ${TOOLS.map((t) => `${t.name}: ${t.payments}`).join(". ")}.`);
  const text = pieces(M.text.replace("credited", "[credited]"))
    .map((p) => {
      if (!p.tap) return esc(p.t);
      const f = p.tap === "credited" ? 0 : field(p.tap);
      return f < 0 ? esc(p.tap) : `<mark class="s-f${f}" style="--i:${f}">${esc(p.tap)}</mark>`;
    })
    .join("");
  root.innerHTML = `<div aria-hidden="true"><p class="s-msg">${text}</p>
 <p class="s-key">${FIELDS.map((f, i) => `<span class="s-f${i}" style="--i:${i}">${f}</span>`).join("")}</p>
 <p class="s-q">All four right, of ${PAYMENTS} payments</p>
 <ul>${TOOLS.map((t, i) => `<li style="--i:${i};--w:${((t.payments / PAYMENTS) * 100).toFixed(2)}%"><span>${t.name}</span><i></i><b>${t.payments}</b></li>`).join("")}</ul></div>`;
  el.append(root);
  if (flat) return;
  let timer = 0;
  const play = () => {
    root.classList.remove("s-on");
    void root.offsetWidth; // the start has to be drawn before the way to the end can be seen
    root.classList.add("s-on");
    timer = setTimeout(play, 9000);
  };
  during(root, play, () => clearTimeout(timer));
}
