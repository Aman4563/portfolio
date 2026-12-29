// A skill with a proof shows where it was used. With a mouse the proof opens beside the skill while the pointer is on
// either of them, and a click keeps it open. Everywhere else a press opens it under its area, one at a time in each area.
import { all, flat } from "./env.ts";
import { once } from "./view.ts";

const mouse = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 861px)");
/** Long enough to cross a skill without opening it, and to reach the proof without losing it. */
const OPEN = 90;
const CLOSE = 240;

export function skills(root: HTMLElement) {
  const buttons = all<HTMLButtonElement>(root, "button.skill");
  const proof = (b: Element) => document.getElementById(b.getAttribute("aria-controls")!)!;
  const isOpen = (b: Element) => b.getAttribute("aria-expanded") === "true";
  let kept: Element | null = null;
  let timer = 0;

  /** Beside its skill, inside its area, and above it when there is no room below. */
  function place(b: HTMLElement) {
    const box = proof(b);
    const area = b.closest<HTMLElement>(".sg")!;
    box.classList.remove("up");
    box.style.setProperty("--x", `${Math.max(0, Math.min(b.offsetLeft - 14, area.clientWidth - box.offsetWidth))}px`);
    box.style.setProperty("--y", `${b.offsetTop + b.offsetHeight + 8}px`);
    const over = box.getBoundingClientRect().bottom > innerHeight - 12 && b.getBoundingClientRect().top > box.offsetHeight + 80;
    if (!over) return;
    box.classList.add("up");
    box.style.setProperty("--y", `${b.offsetTop - box.offsetHeight - 8}px`);
  }
  function open(chosen: HTMLElement | null, among: Element[] = buttons) {
    clearTimeout(timer);
    for (const b of among) {
      b.setAttribute("aria-expanded", String(b === chosen));
      proof(b).classList.toggle("open", b === chosen);
    }
    if (chosen && mouse.matches) place(chosen);
  }

  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button.skill");
    if (!b) return;
    const shut = isOpen(b) && (kept === b || !mouse.matches);
    kept = shut ? null : b;
    open(shut ? null : b, mouse.matches ? buttons : all(b.closest<HTMLElement>(".sg")!, "button.skill"));
  });
  root.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || !mouse.matches) return;
    const on = (e.target as Element).closest<HTMLElement>("button.skill,.pr.open");
    clearTimeout(timer);
    if (on?.matches("button.skill") && !isOpen(on)) {
      timer = window.setTimeout(() => {
        kept = null;
        open(on);
      }, OPEN);
    } else if (!on && !kept) timer = window.setTimeout(open, CLOSE, null);
  });
  root.addEventListener("pointerleave", () => {
    clearTimeout(timer);
    if (mouse.matches && !kept) timer = window.setTimeout(open, CLOSE, null);
  });
  document.addEventListener("pointerdown", (e) => {
    if (!kept || !mouse.matches || (e.target as Element).closest("button.skill,.pr.open")) return;
    kept = null;
    open(null);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const inside = document.activeElement?.closest(".sg");
    const b = buttons.find((x) => isOpen(x) && (mouse.matches || inside?.contains(x)));
    if (!b) return;
    const focused = inside?.contains(b);
    kept = null;
    open(null, mouse.matches ? buttons : all(b.closest<HTMLElement>(".sg")!, "button.skill"));
    if (focused) b.focus({ preventScroll: true });
  });
  // A proof that stood beside its skill has no place there in another layout.
  mouse.addEventListener("change", () => {
    kept = null;
    open(null);
  });

  if (flat) return;
  for (const area of all(root, ".sg")) {
    area.classList.add("wait");
    once(area, () => area.classList.remove("wait"));
  }
}
