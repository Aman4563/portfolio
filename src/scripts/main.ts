import { activity } from "./activity.ts";
import { all, byId, flat, one, query, still } from "./env.ts";
import { footer } from "./footer.ts";
import { hero } from "./hero.ts";
import { readBuilt, refresh } from "./live.ts";
import { projects } from "./projects.ts";
import { results } from "./results.ts";
import { since } from "./since.ts";
import { skills } from "./skills.ts";
import { again, during, near, travel } from "./view.ts";

document.documentElement.classList.toggle("flat", flat);

/** The menu turns solid once the page moves, and marks the section being read. */
function menu() {
  const header = one(document, "header");
  const links = all<HTMLAnchorElement>(header, 'a[href^="#"]:not(.me)');
  const parts = all(document, "section[id], footer[id]");
  const mark = () => {
    header.classList.toggle("on", scrollY > 40);
    let here = "";
    for (const e of parts) if (e.getBoundingClientRect().top < innerHeight * 0.4) here = `#${e.id}`;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) here = "#contact";
    for (const a of links) {
      if (a.hash === here) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
  };
  addEventListener("scroll", mark, { passive: true });
  mark();
}

/** The time bar, role cards and fix cards draw in, and keep a small movement while on screen. */
function drawIn() {
  for (const e of all(document, ".spn, .role, .ofx article")) {
    again(e, () => e.classList.add("in"));
    if (!flat) during(e, () => e.classList.add("run"), () => e.classList.remove("run"));
  }
  if (flat) return;
  for (const r of all(document, ".role"))
    r.addEventListener("pointermove", (e) => {
      const b = r.getBoundingClientRect();
      r.style.setProperty("--mx", `${e.clientX - b.left}px`);
      r.style.setProperty("--my", `${e.clientY - b.top}px`);
    });
}

function copyEmail() {
  const b = byId<HTMLButtonElement>("copy");
  const label = b.textContent;
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy!);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Copy failed";
    }
    setTimeout(() => (b.textContent = label), 1800);
  });
}

readBuilt();
travel();
menu();
drawIn();
copyEmail();
since();
results(byId("results"));
projects(byId("pj"));
skills(byId("skills"));
activity(one(document, ".city"));
footer();
const wash = one(document, ".wash");
// Its curves are trained in the browser, so that work waits until the section is close.
near(wash, () => void import("./research.ts").then((m) => m.research(wash)), "1200px");

void Promise.all([document.fonts.ready, hero()]).then(() => {
  document.body.dataset.ready = "1";
});
if (!still || query.has("live")) {
  const ask = () => setTimeout(() => void refresh(), 800);
  if (document.readyState === "complete") ask();
  else addEventListener("load", ask, { once: true });
}
