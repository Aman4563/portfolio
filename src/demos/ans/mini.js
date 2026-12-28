// The Overview loop: how far each of the four models came ahead of counting words, and where the goal was.
import css from "./ans.css?inline";
import { style } from "../style.js";
import { during } from "../../scripts/view.ts";
import { GOAL, MODELS } from "./ans-data.js";

const LOW = -0.17,
  HIGH = 0.25,
  at = (v) => (((v - LOW) / (HIGH - LOW)) * 100).toFixed(2) + "%",
  signed = (v) => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(3);

export function mini(el, { flat } = {}) {
  style(css);
  const root = document.createElement("div");
  root.className = "d-ans-mini a-on" + (flat ? " a-still" : "");
  root.setAttribute("role", "img");
  root.setAttribute(
    "aria-label",
    `Lead over counting words in agreement with people. The goal was ${signed(GOAL)}. ${MODELS.map((m) => `${m.name}: ${signed(m.lead)}, 95% interval ${signed(m.low)} to ${signed(m.high)}`).join(". ")}. None reached the goal.`,
  );
  root.innerHTML = `<div aria-hidden="true"><p class="a-q">Does a model beat counting words?</p><p class="a-u">Its lead in agreement with people, with the 95% interval</p>
 <div class="a-pl" style="--z:${at(0)};--g:${at(GOAL)}"><div class="a-ax"><span>Just counting words</span><span>Goal +0.10</span></div>
 ${MODELS.map((m, i) => `<div class="a-r" style="--i:${i};--x:${at(m.lead)};--l:${at(m.low)};--h:${at(m.high)}"><p><span>${m.name}</span><b>${signed(m.lead)}</b></p><div class="a-tr"><i class="a-iv"></i><i class="a-dot"></i></div></div>`).join("")}</div>
 <p class="a-end">All four stop short of the goal.</p></div>`;
  el.append(root);
  if (flat) return;
  let timer = 0;
  const play = () => {
    root.classList.remove("a-on");
    void root.offsetWidth; // the start has to be drawn before the way to the end can be seen
    root.classList.add("a-on");
    timer = setTimeout(play, 11000);
  };
  during(root, play, () => clearTimeout(timer));
}
