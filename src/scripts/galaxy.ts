// Embedding galaxy (the Knowledge map block, below Runs), framework-free. The tabs, legend and List view are
// server-rendered by Galaxy.astro; this wires them, paints a 2D canvas at idle after load, and swaps in three.js only
// once the visitor reaches for the stage.
import type { GalaxySource } from "../lib/schema.ts";
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import { colorCss, rgbFor, SOURCE_LABEL, type ColorItem, type ColorMode } from "./galaxy-colors.ts";
import { create2DRenderer } from "./galaxy-2d.ts";
import { runScene, type SceneHandle } from "./galaxy-scene.ts";

interface Item extends ColorItem {
  title: string;
  url: string;
  topic: string;
}

/** Runs `fn` once the page has loaded and the main thread is idle (timeout fallback where idle callbacks are missing). */
function afterLoadIdle(fn: () => void) {
  const go = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 300); // Safari before 18 has no requestIdleCallback
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

/** three.js r188 renders with WebGL2 only. */
function hasWebGL2(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function initGalaxy(root: HTMLElement) {
  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panel = q<HTMLElement>("[data-galaxy-panel]");
  const toggle = q<HTMLButtonElement>("[data-galaxy-toggle]");
  const stage = q<HTMLElement>("[data-galaxy-stage]");
  const legend = q<HTMLElement>("[data-galaxy-legend]");
  const list = q<HTMLElement>("[data-galaxy-list]");
  const probe = q<HTMLElement>("[data-galaxy-probe]");
  // The list rows carry everything the canvas needs, in the same order as the embedded points.
  const items: Item[] = [...list.querySelectorAll<HTMLLIElement>("li[data-source]")].map((li) => {
    const a = li.querySelector("a")!;
    return {
      title: a.textContent ?? "",
      url: a.href,
      source: li.dataset.source as GalaxySource,
      topic: li.dataset.topic ?? "",
      hue: Number(li.dataset.h),
    };
  });
  let mode: ColorMode = "source";
  let scene: SceneHandle | null = null;

  const setMode = (m: ColorMode) => {
    mode = m;
    root.dataset.galaxyColor = m;
    for (const t of tabs) {
      const on = t.dataset.mode === m;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) panel.setAttribute("aria-labelledby", t.id);
    }
    scene?.setColors(rgbFor(probe, items, mode));
  };
  // Only now that the tabs work is the panel their tab panel (the server renders a plain container).
  panel.setAttribute("role", "tabpanel");
  panel.tabIndex = 0;
  setMode(mode);
  tabs.forEach((t, k) => {
    t.addEventListener("click", () => setMode(t.dataset.mode as ColorMode));
    t.addEventListener("keydown", (e) => {
      const next = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      const tab = tabs[(next + tabs.length) % tabs.length];
      setMode(tab.dataset.mode as ColorMode);
      tab.focus();
    });
  });

  toggle.addEventListener("click", () => {
    const on = toggle.getAttribute("aria-pressed") !== "true";
    scene?.clearHover(); // the canvas hides, so no pointerleave will clear it
    toggle.setAttribute("aria-pressed", String(on));
    list.hidden = !on;
    stage.hidden = on;
    legend.hidden = on;
    // A tab panel is focusable only while it has nothing focusable inside.
    if (on) panel.removeAttribute("tabindex");
    else panel.tabIndex = 0;
  });

  new MutationObserver(() => scene?.setColors(rgbFor(probe, items, mode))).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  // Tooltip: title plus source and topic, opening towards the centre so it stays inside the box.
  const tip = document.createElement("div");
  tip.className = "galaxy-tip";
  tip.hidden = true;
  const tipTitle = tip.appendChild(document.createElement("span"));
  tipTitle.className = "galaxy-tip-title";
  const tipMeta = tip.appendChild(document.createElement("span"));
  tipMeta.className = "galaxy-tip-meta";
  const tipDot = document.createElement("i");
  const tipText = document.createTextNode("");
  tipMeta.append(tipDot, tipText);
  stage.appendChild(tip);
  const showTip = (i: number, x: number, y: number) => {
    tip.hidden = i < 0;
    if (i < 0) return;
    const it = items[i];
    tipTitle.textContent = it.title;
    tipText.textContent = `${SOURCE_LABEL[it.source]} · ${it.topic}`;
    tipDot.style.background = colorCss(it, mode);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    const left = x > stage.clientWidth / 2 ? "calc(-100% - 14px)" : "14px";
    const up = y > stage.clientHeight / 2 ? "calc(-100% - 14px)" : "14px";
    tip.style.transform = `translate(${left}, ${up})`;
  };

  afterLoadIdle(() => {
    const points = JSON.parse(q<HTMLScriptElement>("[data-galaxy-points]").textContent ?? "[]") as number[][];
    if (points.length !== items.length || items.length === 0) {
      root.dataset.galaxyMode = "none"; // no data, no canvas (the motion loader waits for this or for ready)
      return;
    }
    const xyz = Float32Array.from(points.flat());
    const s = runScene(stage, create2DRenderer(xyz, rgbFor(probe, items, mode)), {
      reducedMotion: prefersReducedMotion(),
      onHover: showTip,
      onOpen: (i) => window.open(items[i].url, "_blank", "noopener"),
    });
    scene = s;
    // The visitor can turn reduced motion on (or off) mid-session: the rotation stops (or resumes) with it.
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => s.setReducedMotion(e.matches));
    root.dataset.galaxyMode = "2d";
    root.dataset.galaxyReady = "";

    // three.js waits for the first sign of interest in the canvas: a pointer that really moves on the stage or presses
    // it, or focus on the stage panel itself. Focus on the tabs, the toggle or a list link never downloads it. Not
    // pointerenter: the galaxy sits mid-page, and scrolling it under a parked cursor fires pointerenter (and a
    // synthetic pointermove with no movement) without any intent to use it.
    const onFocus = (e: FocusEvent) => {
      if (e.target === panel) upgrade();
    };
    const onMove = (e: PointerEvent) => {
      if (e.movementX !== 0 || e.movementY !== 0) upgrade();
    };
    const upgrade = () => {
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerdown", upgrade);
      panel.removeEventListener("focusin", onFocus);
      if (!hasWebGL2()) return;
      import("./galaxy-webgl.ts")
        .then(({ createWebGLRenderer }) => {
          const r = createWebGLRenderer(xyz, rgbFor(probe, items, mode));
          if (!r) return;
          s.swap(r);
          root.dataset.galaxyMode = "webgl";
        })
        .catch(() => {}); // stay in 2D
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerdown", upgrade);
    panel.addEventListener("focusin", onFocus);
  });
  // Last synchronous step: the controls show only now (galaxy.css), and the inline script's load check passes.
  root.dataset.galaxyWired = "";
}
