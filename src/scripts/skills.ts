// Choosing a place or an area makes the words fly into a new order. Choosing a word shows where it was used.
import { all, flat, narrow, one, onWidth } from "./env.ts";
import { during } from "./view.ts";

interface Word {
  el: HTMLElement;
  size: number;
  area: string;
  used: string[];
  /** Its proof, as written in the page. */
  proof?: Element;
}

export function skills(root: HTMLElement) {
  const wall = one(root, ".wl");
  const panel = one(root, ".pf");
  const filters = all<HTMLButtonElement>(root, "[data-m]");
  const proofs = all(root, ".proofs > div");
  const words: Word[] = [...wall.children].map((e) => {
    const el = e as HTMLElement;
    const used = el.dataset.used?.split(" ") ?? [];
    return { el, size: used.length, area: el.dataset.area!, used };
  });
  const proved = words.filter((w) => w.size);
  proved.forEach((w, i) => (w.proof = proofs[i]));
  const gap = document.createElement("i");
  let mode = "all";
  let current = words[0];
  let mine = false; // the visitor has taken over from the tour
  let tour = 0;

  const isArea = () => /^\d/.test(mode);
  const hit = (w: Word) => mode === "all" || (isArea() ? w.area === mode : w.used.includes(mode));

  /** On phones the proof opens under the row of the chosen word; elsewhere it sits beside the wall. */
  function place() {
    if (!narrow()) {
      if (panel.parentNode !== wall.parentNode) wall.after(panel);
      return;
    }
    panel.remove();
    const middle = current.el.offsetTop + current.el.offsetHeight / 2;
    let e = current.el;
    for (let n = e.nextElementSibling as HTMLElement | null; n && n !== gap && n.offsetTop < middle; n = n.nextElementSibling as HTMLElement | null) e = n;
    e.after(panel);
  }
  function show(w: Word) {
    current = w;
    for (const x of proved) x.el.setAttribute("aria-pressed", String(x === w));
    const copy = w.proof!.cloneNode(true) as Element;
    const chosen = copy.querySelector(`[data-place="${isArea() ? "" : mode}"]`);
    chosen?.parentNode!.prepend(chosen);
    panel.replaceChildren(...copy.children);
    place();
    if (!flat) panel.animate([{ opacity: 0.2, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
  }
  /** Fills each line as full as it goes, so the wall has a straight edge. */
  function pack(list: Word[]): Word[] {
    const line = wall.clientWidth - (narrow() ? 0 : 2);
    const space = parseFloat(getComputedStyle(wall).columnGap);
    const left = list.map((w) => ({ w, width: w.el.offsetWidth - 5 + space }));
    const out: Word[] = [];
    while (left.length) {
      let room = line + space;
      for (let i = 0; i < left.length; ) {
        if (left[i].width <= room || room === line + space) {
          room -= left[i].width;
          out.push(left.splice(i, 1)[0].w);
        } else i++;
      }
    }
    return out;
  }
  function lay(next: string, move = false) {
    const old = move ? words.map((w) => w.el.getBoundingClientRect()) : null;
    mode = next;
    filters.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === mode)));
    const chosen = words.filter(hit);
    const others = words.filter((w) => !hit(w));
    for (const w of words) w.el.className = `wd ${!hit(w) ? "zr" : mode === "all" ? `z${w.size}` : w.size ? "zh" : "zt"}`;
    const set = (a: Word[], b: Word[]) => wall.replaceChildren(...a.map((w) => w.el), gap, ...b.map((w) => w.el));
    const focused = document.activeElement;
    set(chosen, others);
    set(pack(chosen), pack(others));
    if (focused instanceof HTMLElement && wall.contains(focused)) focused.focus({ preventScroll: true });
    show(hit(current) ? current : chosen.find((w) => w.size)!);
    if (!old || flat) return;
    words.forEach(({ el }, i) => {
      const to = el.getBoundingClientRect();
      const from = old[i];
      if (!from.width) return;
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { transformOrigin: "0 0", transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.height / to.height})` },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 700, delay: (to.left + to.top) % 90, easing: "cubic-bezier(.2,.85,.25,1)", fill: "backwards" },
      );
    });
  }
  const own = () => {
    mine = true;
    clearInterval(tour);
    panel.setAttribute("aria-live", "polite");
  };
  root.addEventListener("pointerdown", own);
  root.addEventListener("focusin", own);
  root.addEventListener("click", (e) => {
    const target = e.target as Element;
    const filter = target.closest<HTMLElement>("[data-m]");
    if (filter) {
      own();
      lay(filter.dataset.m === mode ? "all" : filter.dataset.m!, true);
      return;
    }
    const word = proved.find((w) => w.el === target);
    if (word) {
      own();
      show(word);
    }
  });
  lay("all");
  void document.fonts.ready.then(() => lay(mode));
  onWidth(() => lay(mode));
  if (flat) return;

  let first = true;
  let at = 0;
  during(
    wall,
    () => {
      if (first) {
        first = false;
        const b = wall.getBoundingClientRect();
        words.forEach(({ el }, i) => {
          const r = el.getBoundingClientRect();
          const turn = i * 2.399;
          const x = b.left + b.width / 2 - r.left + Math.cos(turn) * 380;
          const y = b.top + b.height / 2 - r.top + Math.sin(turn) * 200;
          el.animate(
            [
              { opacity: 0, transform: `translate(${x}px,${y}px) scale(.4)` },
              { opacity: 1, transform: "none" },
            ],
            { duration: 1100, delay: (i % 17) * 18, easing: "cubic-bezier(.16,.9,.3,1)", fill: "backwards" },
          );
        });
      }
      if (mine || narrow()) return;
      tour = window.setInterval(() => {
        if (++at >= proved.length) return clearInterval(tour);
        show(proved[at]);
      }, 3400);
    },
    () => clearInterval(tour),
  );
}
