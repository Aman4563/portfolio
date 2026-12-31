// The project cards: which one is shown, its tabs, recordings, the small Overview loops and the demos. Every demo is its
// own file, fetched when its tab is opened, hovered or focused. No card changes by itself: somebody may be using it.
import { all, flat, one, query } from "./env.ts";
import { near } from "./view.ts";

type Options = { flat: boolean };
type Demo = { mount(el: HTMLElement, o: Options): void };
type Mini = { mini(el: HTMLElement, o: Options): void };

const DEMOS: Record<string, () => Promise<Demo>> = {
  aud: () => import("../demos/aud/aud.js"),
  sms: () => import("../demos/sms/sms.js"),
  fin: () => import("../demos/fin/fin.js"),
  try: () => import("../demos/try/try.js"),
  rbi: () => import("../demos/rbi/rbi.js"),
  lum: () => import("../demos/lum/lum.js"),
  ans: () => import("../demos/ans/ans.js"),
};
const MINIS: Record<string, () => Promise<Mini>> = {
  aud: () => import("../demos/aud/mini.js"),
  sms: () => import("../demos/sms/mini.js"),
  try: () => import("../demos/try/mini.js"),
  rbi: () => import("../demos/rbi/mini.js"),
  ans: () => import("../demos/ans/mini.js"),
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
      if (b.matches(".sw button")) return;
      // The link in the text disappears with its panel, so focus moves to the tab it opened, and the page follows if
      // that tab is out of sight.
      tabs[v].focus({ preventScroll: true });
      const { top, bottom } = tabs[v].getBoundingClientRect();
      const menu = one(document, "header").getBoundingClientRect().bottom;
      if (top < Math.max(0, menu) || bottom > innerHeight) one(root, ".sw").scrollIntoView({ behavior: flat ? "auto" : "smooth" });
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
  /** `?v=2` opens every card at its third tab. A demo measures its place, so this waits until the card is shown. */
  let v = Number(query.get("v") ?? 0);
  return () => {
    if (v === 1 || v === 2) show(v);
    v = 0;
  };
}

function recording(v: HTMLVideoElement) {
  v.addEventListener("playing", () => v.classList.add("on"));
  new IntersectionObserver((e) => (e.at(-1)!.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.3 }).observe(v);
}

/** The names above the cards. One card is shown at a time, and links to a card anywhere on the page show it first. */
function choose(section: HTMLElement, cards: HTMLElement[]) {
  const opened = cards.map(card);
  const tabs = all<HTMLButtonElement>(section, "[data-p]");
  let at = 0;
  const pick = (n: number) => {
    const back = n < at;
    at = n;
    tabs.forEach((t, i) => {
      t.setAttribute("aria-selected", String(i === n));
      t.tabIndex = i === n ? 0 : -1;
    });
    cards.forEach((c, i) => c.classList.toggle("now", i === n));
    cards[n].style.setProperty("--from", back ? "-1" : "1");
    opened[n]();
  };
  /** Shows the card that an address like "#p-sms" names. */
  const named = (hash: string) => {
    const n = cards.findIndex((c) => `#${c.id}` === hash);
    if (n < 0) return false;
    if (n !== at) pick(n);
    return true;
  };
  section.classList.add("one");
  cards.forEach((c, i) => {
    c.setAttribute("role", "tabpanel");
    c.setAttribute("aria-labelledby", tabs[i].id);
  });
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => pick(i));
    const early = () => void MINIS[t.dataset.p!]?.().catch(() => {});
    t.addEventListener("pointerenter", early, { once: true });
    t.addEventListener("focus", early, { once: true });
    t.addEventListener("keydown", (e) => {
      const last = tabs.length - 1;
      const to = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i ? i - 1 : last, Home: 0, End: last }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      pick(to);
      tabs[to].focus();
    });
  });
  one(section, ".next").addEventListener("click", () => {
    pick((at + 1) % cards.length);
    tabs[at].focus({ preventScroll: true });
    one(section, ".pick").scrollIntoView({ behavior: flat ? "auto" : "smooth" });
  });
  // Before the page travels to a card, the card has to have a place on it.
  document.addEventListener("click", (e) => void named((e.target as Element).closest<HTMLAnchorElement>('a[href^="#p-"]')?.hash ?? ""), true);
  const follow = () => named(location.hash) && cards[at].scrollIntoView();
  addEventListener("hashchange", follow);
  if (!follow()) opened[0]();
}

export function projects(root: HTMLElement) {
  choose(root.closest<HTMLElement>("section")!, all(root, ".card"));
  if (!flat) all<HTMLVideoElement>(root, "video").forEach(recording);
  for (const el of all(root, "[data-mini]")) near(el, () => void MINIS[el.dataset.mini!]().then((m) => m.mini(el, { flat })).catch(console.error));
}
