// "How I test AI systems": three steps, each with a figure that replays when its step is read again.
import { experiment } from "../lib/experiment.ts";
import { CHART_HEIGHT, FIRST_SOLVE, rewardChart, solvedText, solvedWithin } from "../lib/figures.ts";
import { ambient } from "./ambient.ts";
import { all, byId, flat, narrow, one } from "./env.ts";
import { again } from "./view.ts";

export function research(root: HTMLElement) {
  const setShape = ambient(root);
  const replay: (() => void)[] = [];
  const figure = (n: number, el: Element, f: (now: boolean) => void) => {
    if (flat) return f(true);
    replay[n] = () => f(false);
    if (narrow()) again(el, f);
  };

  /* Pass@k: drag the slider, and the tasks solved at least once turn blue. */
  const grid = byId<SVGSVGElement>("grid");
  const slider = byId<HTMLInputElement>("k");
  const dots = [...grid.children] as SVGElement[];
  let touched = false;
  let timer = 0;
  const pass = () => {
    const k = Number(slider.value);
    dots.forEach((c, i) => {
      const on = FIRST_SOLVE[i] <= k;
      c.setAttribute("fill", on ? "#1F4FE0" : "#D5DDF0");
      c.style.transform = on ? "" : "scale(.62)";
    });
    byId("kv").textContent = String(k);
    byId("pk").textContent = `${solvedWithin(k)} of 100`;
    byId("pt").textContent = solvedText(k);
  };
  slider.addEventListener("input", () => {
    touched = true;
    clearInterval(timer);
    pass();
  });
  figure(0, grid, (now) => {
    if (touched) return;
    clearInterval(timer);
    slider.value = now ? "4" : "1";
    pass();
    if (now) return;
    timer = window.setInterval(() => {
      const k = Number(slider.value);
      if (k >= 5) return clearInterval(timer);
      slider.value = String(k + 1);
      pass();
    }, 650);
  });

  /* A merged pull request splits into the task and the hidden tests. */
  const flow = one(root, ".flow").parentElement!;
  if (!flat) flow.classList.add("pre");
  figure(1, flow, (now) => {
    if (now) return;
    flow.classList.add("pre");
    setTimeout(() => flow.classList.remove("pre"), 380);
  });

  /* Reward curves of 20 agents, worked out in this browser. */
  const chart = byId<SVGSVGElement>("lines");
  const graders = all<HTMLButtonElement>(root, ".seg button");
  const SAYS = ["Test score climbs to the top while the work really done falls, because the visible tests can be cheated", "With hidden tests, the score and the work really done climb together"];
  let sealed = false;
  let frame = 0;
  const lines = (upTo = 1) => {
    const width = one(root, ".fg:last-child .panel").clientWidth - (innerWidth < 860 ? 36 : 72);
    if (width <= 0) return;
    chart.setAttribute("viewBox", `0 0 ${width} ${CHART_HEIGHT}`);
    chart.setAttribute("aria-label", SAYS[Number(sealed)]);
    chart.innerHTML = rewardChart(sealed ? experiment().hidden : experiment().visible, { width, sealed, upTo });
  };
  const play = () => {
    cancelAnimationFrame(frame);
    if (flat) return lines();
    const t0 = performance.now();
    const step = (t: number) => {
      const f = Math.min(1, Math.max(0.02, (t - t0) / 1700));
      lines(f);
      if (f < 1) frame = requestAnimationFrame(step);
    };
    step(t0);
  };
  lines(flat ? 1 : 0.02);
  figure(2, chart, play);
  graders.forEach((b) =>
    b.addEventListener("click", () => {
      sealed = b.dataset.h === "1";
      graders.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      play();
    }),
  );
  addEventListener("resize", () => lines());

  /* The step in the middle of the screen is the one being read. */
  const steps = all(root, ".st1");
  const figures = all(root, ".fg");
  let current = -1;
  const read = (i: number) => {
    if (i === current) return;
    current = i;
    setShape(i);
    if (!narrow()) replay[i]?.();
    steps.forEach((s, n) => s.classList.toggle("on", n === i));
    figures.forEach((f, n) => f.classList.toggle("on", n === i));
  };
  read(0);
  root.dataset.lit = "1"; // the chart has been drawn for the real width
  const middle = new IntersectionObserver((e) => e.forEach((x) => x.isIntersecting && read(steps.indexOf(x.target as HTMLElement))), { rootMargin: "-45% 0px -50% 0px" });
  steps.forEach((s) => middle.observe(s));
  if (!flat && !narrow()) again(grid, () => current === 0 && replay[0]());
}
