// A skill with a proof opens it under its area, one at a time in each area.
import { all, flat } from "./env.ts";
import { once } from "./view.ts";

export function skills(root: HTMLElement) {
  for (const area of all(root, ".sg")) {
    const buttons = all(area, "button.skill");
    const open = (chosen: Element | null) => {
      for (const b of buttons) {
        b.setAttribute("aria-expanded", String(b === chosen));
        document.getElementById(b.getAttribute("aria-controls")!)!.classList.toggle("open", b === chosen);
      }
    };
    area.addEventListener("click", (e) => {
      const b = (e.target as Element).closest("button.skill");
      if (b) open(b.getAttribute("aria-expanded") === "true" ? null : b);
    });
    area.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const b = buttons.find((x) => x.getAttribute("aria-expanded") === "true");
      if (!b) return;
      open(null);
      b.focus({ preventScroll: true });
    });
    if (flat) continue;
    area.classList.add("wait");
    once(area, () => area.classList.remove("wait"));
  }
}
