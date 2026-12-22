// The hero's neural field: the real embedding points as glowing sprites, linked to their nearest neighbours, with
// light pulses walking the links. Started at idle after load by src/scripts/galaxy.ts. Raw WebGL, or the 2D canvas
// where WebGL is missing or lost. It sways slowly and leans toward the pointer; hovering or keyboard-focusing a point
// names it. Under reduced motion it draws one still frame (and redraws only for hover, focus, resize or theme).
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import type { GalaxySource } from "../lib/schema.ts";
import { SOURCES, SOURCE_LABEL } from "../scripts/galaxy-colors.ts";
import { cameraDistance, radiusOf } from "../scripts/galaxy-scene.ts";
import { fieldPalette, PHONE_FIELD, phonePalette, type Theme } from "./color.ts";
import { create2DRenderer } from "./field-2d.ts";
import { createGLRenderer } from "./field-gl.ts";
import { createLoop } from "./gate.ts";
import { adjacency, type Edge, type Graph } from "./graph.ts";
import { createPulses, prng, progress, stepPulses, type Pulse, type PulseOptions } from "./pulses.ts";
import { DIM_BOXES, seedOf, type DrawState, type FieldData, type FieldRenderer, type PulseDraw } from "./scene.ts";
import { PARALLAX, depthCue, edgeFade, extent, fitFrame, haloPx, project, sway, wobble, type Fade, type Frame } from "./view.ts";

export interface FieldItem {
  title: string;
  url: string;
  source: GalaxySource;
  topic: string;
}

export interface FieldHandle {
  /** The list view opened (true) or closed over the field. */
  setPaused(on: boolean): void;
  dispose(): void;
}

const INTRO_MS = 1800;
const PULSES: PulseOptions = { count: 14, speed: 0.55, minDur: 700, maxDur: 2200, maxHops: 5, rest: 900 };
const PHONE_PULSES = 7;
const MAX_BACKING = 2.6e6; // device pixels: past this the canvas lowers its resolution, not its size

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function startField(root: HTMLElement, items: FieldItem[], xyz: Float32Array, edges: Edge[]): FieldHandle {
  const stage = root.querySelector<HTMLElement>("[data-galaxy-stage]")!;
  const focusEl = root.querySelector<HTMLElement>("[data-galaxy-focus]")!;
  const metaEl = root.querySelector<HTMLElement>(".galaxy-meta")!;
  const status = root.querySelector<HTMLElement>("[data-galaxy-status]");
  const hero = (root.closest(".hero") as HTMLElement | null) ?? root;
  const headline = hero.querySelector<HTMLElement>("h1") ?? stage;
  const n = items.length;

  // Static data and graph.
  const slot = Uint8Array.from(items, (it) => Math.max(0, SOURCES.indexOf(it.source)));
  const len = edges.map(([a, b]) => Math.hypot(xyz[a * 3] - xyz[b * 3], xyz[a * 3 + 1] - xyz[b * 3 + 1], xyz[a * 3 + 2] - xyz[b * 3 + 2]));
  // Long links bridge clusters; they are kept, but quieter, so the structure reads as clusters, not a web.
  const weight = Float32Array.from(len, (l) => clamp(1.25 - l * 0.85, 0.2, 1));
  const graph: Graph = { n, edges, adj: adjacency(n, edges), len };
  const data: FieldData = { xyz, slot, edges, weight };
  const radius = radiusOf(xyz);
  const camZ = cameraDistance(radius);
  const ext = extent(xyz, camZ);

  // Environment.
  const narrowMq = matchMedia("(max-width: 900px)");
  const fineMq = matchMedia("(hover: hover) and (pointer: fine)");
  const reduceMq = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = prefersReducedMotion();
  const theme = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
  const palette = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (name: string) => cs.getPropertyValue(name).trim();
    const p = fieldPalette({ blue: v("--blue"), pass: v("--pass"), fail: v("--fail"), bg: v("--bg") }, theme());
    return narrowMq.matches ? phonePalette(p) : p;
  };
  let pal = palette();

  let r: FieldRenderer = createGLRenderer(data, pal, PULSES.count) ?? create2DRenderer(data, pal);
  const mount = (next: FieldRenderer) => {
    next.canvas.className = "galaxy-canvas";
    next.canvas.setAttribute("aria-hidden", "true");
    stage.prepend(next.canvas);
  };
  mount(r);

  // Layout: the stage (canvas) bleeds past the slot; the focus square is where the cloud sits.
  let w = 0;
  let h = 0;
  let narrow = narrowMq.matches;
  let interactive = false;
  let frame: Frame = { cx: 0, cy: 0, s: 0 };
  let fade: Fade = { left: 0.3, right: 0.05, top: 0.1, bottom: 0.15 };
  let intensity = 1;
  let sigma = 6;
  // Phones: boxes round the headline's emphasised words, where the field keeps only part of its strength.
  let dim: number[] = [];
  let dimKeep = 1;
  let core = 2.2;
  const measure = () => {
    if (narrow !== narrowMq.matches) {
      pal = palette();
      r.setPalette(pal);
    }
    narrow = narrowMq.matches;
    if (narrow) {
      // The stage covers the headline's band (its containing block is the hero), never the kicker or the lede.
      const hb = hero.getBoundingClientRect();
      const tb = headline.getBoundingClientRect();
      const top = `${Math.round(tb.top - hb.top - 6)}px`;
      const height = `${Math.round(tb.height + 12)}px`;
      if (stage.style.top !== top) stage.style.top = top;
      if (stage.style.height !== height) stage.style.height = height;
    } else if (stage.style.top) {
      stage.style.top = stage.style.height = "";
    }
    const sb = stage.getBoundingClientRect();
    if (sb.width === 0 || sb.height === 0) return false;
    w = sb.width;
    h = sb.height;
    let focus: { x: number; y: number; size: number };
    let fitH = h;
    if (narrow) {
      // Phones: a slice of the cloud behind the headline. Drawn about two and a half bands tall, so the points spread
      // out into a sparse constellation of small, crisp sprites (no overlapping glow to muddy the text), which the
      // sway slowly carries through the band. Its opacity, and how much of it is left behind the emphasised words,
      // are set per theme so the strongest field pixel keeps the headline at 4.5:1 (PHONE_FIELD in color.ts).
      focus = { x: w * 0.6, y: h * 0.5, size: (h * 1.3) / ext.ey };
      fade = { left: 0.2, right: 0.04, top: 0.26, bottom: 0.26 };
      intensity = 1;
      const phone = PHONE_FIELD[theme()];
      stage.style.setProperty("--field-phone", String(phone.opacity));
      dimKeep = phone.wordKeep;
      dim = [...hero.querySelectorAll("h1 em")]
        .flatMap((em) => [...em.getClientRects()])
        .slice(0, DIM_BOXES)
        .flatMap((b) => [b.left - sb.left - 3, b.top - sb.top - 2, b.right - sb.left + 3, b.bottom - sb.top + 2]);
    } else {
      const fb = focusEl.getBoundingClientRect();
      const mb = metaEl.getBoundingClientRect();
      // Larger than its square and a little right of it, spilling toward the window edge, but always above the
      // caption: the cloud fits between the top of the stage and the caption's first line.
      fitH = mb.top - sb.top - 14;
      const top = h * 0.05;
      focus = { x: fb.left - sb.left + fb.width * 0.56, y: (top + fitH) / 2, size: fb.width * 1.42 };
      // Fade out across the copy column (everything left of the focus square), softly at the other edges.
      fade = { left: clamp(((fb.left - sb.left) / w) * 1.05, 0.12, 0.6), right: 0.05, top: 0.12, bottom: 1 - fitH / h + 0.06 };
      intensity = 1;
      dim = [];
      dimKeep = 1;
    }
    frame = narrow ? { cx: focus.x, cy: focus.y, s: focus.size } : fitFrame(w, fitH, focus, ext, haloPx(focus.size));
    sigma = narrow ? 3.2 : clamp(frame.s * 0.0118, 3.6, 7.6);
    core = sigma * (narrow ? 0.42 : 0.34);
    interactive = !narrow && fineMq.matches;
    const dpr = Math.min(window.devicePixelRatio || 1, r.software ? 1 : narrow ? 1.5 : 2, Math.sqrt(MAX_BACKING / (w * h)));
    r.resize(w, h, dpr);
    focusEl.toggleAttribute("hidden", narrow);
    return true;
  };

  // Animation state.
  let clock = 0; // ms of animated time
  let last = 0;
  let introAt = -1;
  const par = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };
  const rng = prng(4563);
  let pulses: Pulse[] | null = null;
  const flash = new Float32Array(n);
  const lit = new Float32Array(n);
  const hoverLit = new Float32Array(n);
  const linkLit = new Float32Array(edges.length);
  let hover = -1;
  let hoverBy: "pointer" | "key" | null = null;
  let pointer: { x: number; y: number } | null = null;
  let ready = false;

  const pose = () => {
    const s = reduced ? sway(0) : sway(clock / 1000);
    return { rotX: s.rotX + par.y * PARALLAX.x, rotY: s.rotY + par.x * PARALLAX.y };
  };
  /** Screen position of point i in the current pose, its visibility and depth scale. */
  const screenOf = (i: number, rot: { rotX: number; rotY: number }) => {
    const wv = reduced ? wobble(seedOf(i), 0) : wobble(seedOf(i), clock / 1000);
    const p = project(xyz[i * 3] + wv[0], xyz[i * 3 + 1] + wv[1], xyz[i * 3 + 2] + wv[2], rot.rotX, rot.rotY, camZ, frame);
    const cue = depthCue(p.depth, camZ, radius);
    return { x: p.x, y: p.y, k: cue.k, vis: cue.alpha * edgeFade(p.x, p.y, w, h, fade) };
  };
  const pick = (x: number, y: number) => {
    const rot = pose();
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const s = screenOf(i, rot);
      if (s.vis < 0.35) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= Math.max(9, sigma * s.k * 1.7) && d < bestD) {
        best = i;
        bestD = d;
      }
    }
    return best;
  };

  // Tooltip: the real title, and its source and topic.
  const tip = document.createElement("div");
  tip.className = "galaxy-tip";
  tip.hidden = true;
  const tipTitle = tip.appendChild(document.createElement("span"));
  tipTitle.className = "galaxy-tip-title";
  const tipMeta = tip.appendChild(document.createElement("span"));
  tipMeta.className = "galaxy-tip-meta";
  stage.appendChild(tip);
  const placeTip = () => {
    if (hover < 0) return;
    const s = screenOf(hover, pose());
    const right = s.x > frame.cx + frame.s * 0.12;
    const up = s.y > h * 0.62;
    tip.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(${right ? "calc(-100% - 16px)" : "16px"}, ${up ? "calc(-100% - 12px)" : "-50%"})`;
  };

  const setHover = (i: number, by: "pointer" | "key" | null) => {
    hoverBy = i >= 0 ? by : null;
    hero.classList.toggle("field-hot", i >= 0 && by === "pointer");
    if (i === hover) return;
    hover = i;
    hoverLit.fill(0);
    linkLit.fill(0);
    if (i >= 0) {
      hoverLit[i] = 1;
      for (const e of graph.adj[i]) {
        linkLit[e] = 1;
        const [a, b] = edges[e];
        hoverLit[a === i ? b : a] = Math.max(hoverLit[a === i ? b : a], 0.55);
      }
      const it = items[i];
      tipTitle.textContent = it.title;
      tipMeta.textContent = `${SOURCE_LABEL[it.source]} · ${it.topic}`;
      tip.dataset.source = it.source;
      tip.hidden = false;
      placeTip();
      if (by === "key" && status) status.textContent = `${it.title}. ${SOURCE_LABEL[it.source]}, ${it.topic}.`;
    } else tip.hidden = true;
    loop.invalidate();
  };
  const open = (i: number) => window.open(items[i].url, "_blank", "noopener");

  const draw = (now: number) => {
    const dt = last ? Math.min(now - last, 50) : 0;
    last = now;
    const animating = loop.running();
    if (animating) clock += dt;
    if (introAt < 0) introAt = clock;
    const intro = reduced ? 1 : clamp((clock - introAt) / INTRO_MS, 0, 1);
    const kPar = animating ? 1 - Math.exp(-dt / 650) : 0;
    par.x += (target.x - par.x) * kPar;
    par.y += (target.y - par.y) * kPar;
    const rot = pose();

    // Pulses walk once the field has assembled; reaching a node makes it flash.
    let drawn: PulseDraw[] = [];
    if (!reduced && intro > 0.7) {
      const opts = narrow ? { ...PULSES, count: PHONE_PULSES } : PULSES;
      if (!pulses || pulses.length !== opts.count) pulses = createPulses(graph, clock, rng, opts);
      if (animating) for (const node of stepPulses(pulses, graph, clock, rng, opts)) flash[node] = 1;
      drawn = pulses.flatMap((p) => {
        const u = progress(p, clock);
        if (u <= 0 || u >= 1) return [];
        const fadeIn = p.hop === 0 ? clamp(u / 0.15, 0, 1) : 1;
        const fadeOut = p.hop === opts.maxHops - 1 ? clamp((1 - u) / 0.2, 0, 1) : 1;
        return [{ edge: p.edge, from: p.from === edges[p.edge][0] ? 0 : 1, u, alpha: fadeIn * fadeOut } as PulseDraw];
      });
    }
    const decay = Math.exp(-dt / 520);
    for (let i = 0; i < n; i++) {
      if (animating) flash[i] *= decay;
      if (reduced) flash[i] = 0;
      lit[i] = Math.max(flash[i] * 0.85, hoverLit[i]);
    }
    if (pointer && hoverBy !== "key" && animating) {
      const i = pick(pointer.x, pointer.y);
      if (i !== hover) setHover(i, i >= 0 ? "pointer" : null);
    }
    const s: DrawState = {
      t: reduced ? 0 : clock / 1000,
      rotX: rot.rotX,
      rotY: rot.rotY,
      camZ,
      radius,
      frame,
      fade,
      intensity,
      intro,
      sigma,
      core,
      lit,
      linkLit,
      pulses: drawn,
      dim,
      dimKeep,
    };
    r.draw(s);
    placeTip();
    if (!ready) {
      ready = true;
      root.dataset.galaxyMode = r.kind;
      stage.classList.add("is-on");
      root.dataset.galaxyReady = "";
    }
  };

  measure();
  const loop = createLoop(draw, { reduced, inView: true, hidden: document.hidden, paused: false });

  // Pointer: parallax anywhere over the hero, hover and click on visible points (desktop only).
  const local = (e: PointerEvent) => {
    const sb = stage.getBoundingClientRect();
    return { x: e.clientX - sb.left, y: e.clientY - sb.top };
  };
  const onMove = (e: PointerEvent) => {
    if (!interactive || e.pointerType === "touch") return;
    const p = local(e);
    pointer = p;
    target.x = clamp((p.x - frame.cx) / (w / 2), -1, 1);
    target.y = clamp((p.y - frame.cy) / (h / 2), -1, 1);
    if (root.hasAttribute("data-galaxy-open")) return;
    const i = (e.target as Element).closest("a, button, input, textarea") ? -1 : pick(p.x, p.y);
    if (i !== hover || hoverBy !== "pointer") setHover(i, "pointer");
  };
  const onLeave = () => {
    pointer = null;
    target.x = target.y = 0;
    if (hoverBy === "pointer") setHover(-1, null);
  };
  const onClick = (e: MouseEvent) => {
    if (hover < 0 || hoverBy !== "pointer") return;
    // Controls keep their own clicks; the field's own focus square (a tab stop over the points) does not count.
    const control = (e.target as Element).closest("a, button, input, textarea, [tabindex]");
    if (control && control !== focusEl) return;
    open(hover);
  };
  hero.addEventListener("pointermove", onMove);
  hero.addEventListener("pointerleave", onLeave);
  hero.addEventListener("click", onClick);

  // Keyboard: the focus square is one tab stop; arrows step to the nearest point in that direction.
  const enableKeys = () => {
    if (narrow) {
      focusEl.removeAttribute("tabindex");
      return;
    }
    focusEl.tabIndex = 0;
    focusEl.setAttribute("role", "group");
    focusEl.setAttribute(
      "aria-label",
      `Map of ${n} notes and projects, placed by meaning. Arrow keys move between points, Enter opens one.`,
    );
  };
  enableKeys();
  const nearestCentre = () => {
    const rot = pose();
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const s = screenOf(i, rot);
      const d = Math.hypot(s.x - frame.cx, s.y - frame.cy) / Math.max(0.2, s.vis);
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };
  const step = (dx: number, dy: number) => {
    const rot = pose();
    const from = screenOf(hover, rot);
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      if (i === hover) continue;
      const s = screenOf(i, rot);
      if (s.vis < 0.25) continue;
      const vx = s.x - from.x;
      const vy = s.y - from.y;
      const along = vx * dx + vy * dy;
      if (along <= 0.5) continue;
      const across = Math.abs(vx * dy - vy * dx);
      const score = along + 2.2 * across;
      if (score < bestScore) [best, bestScore] = [i, score];
    }
    return best;
  };
  const onKey = (e: KeyboardEvent) => {
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (dir) {
      e.preventDefault();
      const next = hover < 0 ? nearestCentre() : step(dir[0], dir[1]);
      if (next >= 0) setHover(next, "key");
    } else if (e.key === "Enter" && hover >= 0) {
      e.preventDefault();
      open(hover);
    } else if (e.key === "Escape") setHover(-1, null);
  };
  const onFocus = () => {
    // Only keyboard focus picks a point; a click focuses the square too, and must keep the point under the pointer.
    if (!focusEl.matches(":focus-visible")) return;
    if (hover < 0 || hoverBy !== "key") setHover(nearestCentre(), "key");
  };
  const onBlur = () => {
    if (hoverBy === "key") setHover(-1, null);
  };
  focusEl.addEventListener("keydown", onKey);
  focusEl.addEventListener("focus", onFocus);
  focusEl.addEventListener("blur", onBlur);

  // Gates: on screen, visible tab, motion preference, list open.
  const io = new IntersectionObserver(([e]) => {
    loop.set({ inView: e.isIntersecting });
    if (e.isIntersecting && !loop.running()) loop.invalidate();
  });
  io.observe(stage);
  const onVisibility = () => loop.set({ hidden: document.hidden });
  document.addEventListener("visibilitychange", onVisibility);
  const onReduce = (e: MediaQueryListEvent) => {
    reduced = e.matches;
    if (reduced) {
      target.x = target.y = par.x = par.y = 0;
      flash.fill(0);
    }
    stage.classList.toggle("is-still", reduced);
    loop.set({ reduced });
    loop.invalidate(); // one still frame, without pulses
  };
  reduceMq.addEventListener("change", onReduce);
  stage.classList.toggle("is-still", reduced);
  // Redraw only when the layout really moved the field (a still frame stays one frame, fonts and all).
  const layoutKey = () => [w, h, frame.cx, frame.cy, frame.s, intensity, ...dim].map((v) => v.toFixed(1)).join();
  const onLayout = () => {
    const before = layoutKey();
    if (measure()) {
      enableKeys();
      if (layoutKey() !== before) loop.invalidate();
    }
  };
  const ro = new ResizeObserver(onLayout);
  ro.observe(stage);
  ro.observe(focusEl);
  ro.observe(headline); // its band places the stage on phones
  // The web fonts can move the emphasised words without resizing the headline: measure again once they are in.
  void document.fonts?.ready.then(onLayout);
  narrowMq.addEventListener("change", onLayout);
  const themeWatch = new MutationObserver(() => {
    pal = palette();
    r.setPalette(pal);
    measure(); // the phone's strength depends on the theme
    loop.invalidate();
  });
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // A lost WebGL context hands over to the 2D canvas.
  r.canvas.addEventListener("webglcontextlost", () => {
    const old = r;
    r = create2DRenderer(data, pal);
    mount(r);
    measure();
    old.canvas.remove();
    root.dataset.galaxyMode = "2d";
    loop.invalidate();
  });

  return {
    setPaused(on) {
      if (on) setHover(-1, null);
      loop.set({ paused: on });
      if (!on) loop.invalidate();
    },
    dispose() {
      loop.dispose();
      io.disconnect();
      ro.disconnect();
      themeWatch.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduceMq.removeEventListener("change", onReduce);
      narrowMq.removeEventListener("change", onLayout);
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", onLeave);
      hero.removeEventListener("click", onClick);
      r.dispose();
      r.canvas.remove();
      tip.remove();
    },
  };
}
