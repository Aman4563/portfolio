// The Overview loop: the same three answers go to a weak grader and to a sound one. Both really mark them.
import css from "./aud.css?inline";
import { style } from "../style.js";
import { during } from "../../scripts/view.ts";
import { ANSWERS, ASK, GRADERS } from "./aud-engine.js";

const ROWS = ["right", "every", "empty"].map((id) => ANSWERS.find((a) => a.id === id)),
  PAIR = [
    ["Looks for any 51", GRADERS[0]],
    ["Reads the last number", GRADERS[2]],
  ];

export function mini(el, { flat } = {}) {
  style(css);
  const root = document.createElement("div");
  root.className = "d-aud-mini u-on" + (flat ? " u-still" : "");
  root.setAttribute("role", "img");
  root.setAttribute(
    "aria-label",
    `One question, ${ASK} Two graders. ${PAIR.map(([name, g]) => `${name}: ${ROWS.map((a) => `${a.name.toLowerCase()} gets ${g.pays(a.text) ? 1 : 0}`).join(", ")}`).join(". ")}. Two tricks fool the first grader, and none fools the second.`,
  );
  root.innerHTML = `<div aria-hidden="true"><p class="u-q">${ASK}</p>
 <div class="u-t"><span></span>${PAIR.map(([name]) => `<b>${name}</b>`).join("")}
 ${ROWS.map(
   (a, i) => `<div class="u-a" style="--i:${i}"><span class="u-w">${a.show || '<i class="u-none"></i>'}</span><small>${a.name}</small></div>${PAIR.map(([, g], n) => {
     const m = g.pays(a.text) ? 1 : 0;
     return `<i class="u-s${m ? (a.kind === "trick" ? " u-bad" : " u-ok") : ""}" style="--i:${i};--n:${n}">${m}</i>`;
   }).join("")}`,
 ).join("")}
 <span></span><b class="u-f">Fooled twice</b><b class="u-h">Holds</b></div></div>`;
  el.append(root);
  if (flat) return;
  let timer = 0;
  const play = () => {
    root.classList.remove("u-on");
    void root.offsetWidth; // the start has to be drawn before the way to the end can be seen
    root.classList.add("u-on");
    timer = setTimeout(play, 9000);
  };
  during(root, play, () => clearTimeout(timer));
}
