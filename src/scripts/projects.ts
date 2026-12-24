// The project cards: tabs, recordings, the small Overview loops and the demos. Every demo is its own file, fetched when
// its tab is opened, hovered or focused.
import { all, flat, one, query } from "./env.ts";
import { near } from "./view.ts";

type Options = { flat: boolean };
type Demo = { mount(el: HTMLElement, o: Options): void };
type Mini = { mini(el: HTMLElement, o: Options): void };

const DEMOS: Record<string, () => Promise<Demo>> = {
  fin: () => import("../demos/fin/fin.js"),
  try: () => import("../demos/try/try.js"),
  rbi: () => import("../demos/rbi/rbi.js"),
  lum: () => import("../demos/lum/lum.js"),
  cha: () => import("../demos/cha/cha.js"),
};
const MINIS: Record<string, () => Promise<Mini>> = {
  try: () => import("../demos/try/mini.js"),
  rbi: () => import("../demos/rbi/mini.js"),
  cha: () => import("../demos/cha/mini.js"),
};

const LOST = "This part could not be loaded. Check your connection and open the tab again.";

/** Loads and mounts a demo once. If the network is down it says so and tries again on the next visit to the tab. */
function demo(pane: HTMLElement, id: string) {
  let state: "new" | "loading" | "ready" = "new";
  return async () => {
    if (state !== "new") return;
    state = "loading";
    pane.classList.add("wait");
    pane.setAttribute("aria-busy", "true");
    try {
      const m = await DEMOS[id]();
      await document.fonts.ready;
      pane.replaceChildren();
      m.mount(pane, { flat });
      state = "ready";
    } catch (e) {
      console.error(e); // a fault in the demo itself should not look like a lost connection
      state = "new";
      const p = document.createElement("p");
      p.className = "off";
      p.setAttribute("role", "status");
      p.textContent = LOST;
      pane.replaceChildren(p);
    }
    pane.classList.remove("wait");
    pane.removeAttribute("aria-busy");
  };
}

function card(root: HTMLElement) {
  const id = root.id.slice(2);
  const panes = all(root, ".pane");
  const tabs = all<HTMLButtonElement>(root, ".sw button");
  const load = demo(panes[2], id);
  let drawn = false;
  const show = (v: number) => {
    tabs.forEach((t, n) => {
      t.setAttribute("aria-selected", String(n === v));
      t.tabIndex = n === v ? 0 : -1;
    });
    panes.forEach((p, n) => (p.hidden = n !== v));
    if (v === 1 && !drawn) {
      drawn = true;
      const how = one(panes[1], ".how");
      import("./systems.ts").then(
        (m) => {
          how.classList.remove("lost");
          how.querySelector(".off")?.remove();
          m.systems(how, id);
        },
        () => {
          drawn = false; // opening the tab again tries again
          if (how.classList.contains("lost")) return;
          const p = document.createElement("p");
          p.className = "off";
          p.setAttribute("role", "status");
          p.textContent = LOST;
          how.classList.add("lost");
          how.append(p);
        },
      );
    }
    if (v === 2) void load();
  };
  for (const b of all<HTMLButtonElement>(root, "[data-v]")) {
    const v = Number(b.dataset.v);
    b.addEventListener("click", () => {
      show(v);
      // The link in the text disappears with its panel, so focus moves to the tab it opened.
      if (!b.matches(".sw button")) tabs[v].focus({ preventScroll: true });
    });
    if (v !== 2) continue;
    const early = () => void DEMOS[id]().catch(() => {});
    b.addEventListener("pointerenter", early, { once: true });
    b.addEventListener("focus", early, { once: true });
  }
  tabs.forEach((t, n) =>
    t.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = (n + step + 3) % 3;
      show(next);
      tabs[next].focus();
    }),
  );
  const v = Number(query.get("v") ?? 0);
  if (v === 1 || v === 2) show(v);
}

function recording(v: HTMLVideoElement) {
  v.addEventListener("playing", () => v.classList.add("on"));
  new IntersectionObserver((e) => (e.at(-1)!.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.3 }).observe(v);
}

/** Keeps the end of a tall card within reach, and moves the page when the keyboard enters a covered part of a card. */
function reachable(cards: HTMLElement[]) {
  const sizes = new ResizeObserver((entries) => {
    for (const e of entries) (e.target as HTMLElement).style.setProperty("--h", `${(e.target as HTMLElement).offsetHeight}px`);
  });
  cards.forEach((c, i) => {
    sizes.observe(c);
    const next = cards[i + 1];
    if (!next) return;
    c.addEventListener("focusin", (e) => {
      const el = e.target as HTMLElement;
      if (innerWidth <= 860 || !el.matches(":focus-visible")) return;
      const hidden = el.getBoundingClientRect().bottom + 16 - next.getBoundingClientRect().top;
      if (hidden > 0) scrollBy(0, -hidden);
    });
  });
}

export function projects(root: HTMLElement) {
  const cards = all(root, ".card");
  cards.forEach(card);
  if (!flat) all<HTMLVideoElement>(root, "video").forEach(recording);
  for (const el of all(root, "[data-mini]")) near(el, () => void MINIS[el.dataset.mini!]().then((m) => m.mini(el, { flat })).catch(console.error));
  reachable(cards);
  if (flat) return;

  // A card sinks back as the next one slides over it.
  const sink = () => {
    if (innerWidth <= 860) return cards.forEach((c) => c.style.removeProperty("--k"));
    const tops = cards.map((c) => c.getBoundingClientRect().top);
    const heights = cards.map((c) => c.offsetHeight);
    cards.slice(0, -1).forEach((c, i) => {
      const k = Math.min(1, Math.max(0, (tops[i] + heights[i] - tops[i + 1]) / (heights[i] * 0.92)));
      c.style.setProperty("--k", k.toFixed(3));
    });
  };
  let busy = 0;
  const later = () => {
    busy ||= requestAnimationFrame(() => {
      busy = 0;
      sink();
    });
  };
  addEventListener("scroll", later, { passive: true });
  addEventListener("resize", later);
}
