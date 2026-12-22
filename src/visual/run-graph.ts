// Motion and interaction for the hero run graph (src/components/RunGraph.astro). The server HTML is the complete,
// static graph; this adds, after load:
//   - a slow drift of every node around its laid-out rest position (graph-layout.ts drift), edges following;
//   - nodes breathing (halo scale) and a ping where a pulse arrives;
//   - light pulses along owner -> repo and owner -> upstream edges, scheduled by real activity (graph-pulses.ts);
//   - hover (nearest node within reach), focus and tap: the node, its edges and neighbours light up and the readout
//     shows its numbers; a repo node scrolls to its run tile, the others open on GitHub.
// One requestAnimationFrame loop, running only while the graph is on screen, the tab is visible and reduced motion is
// off. Turning reduced motion on mid-session stops it within the frame and puts the graph back at rest.
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import { control, pick, qLength, qPoint, toViewBox, type Pt } from "./graph-geom.ts";
import { drift } from "./graph-layout.ts";
import { createScheduler, mulberry32, type Pulse } from "./graph-pulses.ts";

interface Data {
  nodes: { id: string; kind: "owner" | "repo" | "ext"; repo: string | null }[];
  edges: { id: string; a: string; b: string; kind: "owns" | "merged" | "shares"; weight: number }[];
  layouts: Record<string, { w: number; h: number; drift: number; nodes: [number, number, number][]; bends: number[] }>;
}

const SVG = "http://www.w3.org/2000/svg";
const POOL = 11; // most pulses in flight (scheduled ones and relays)
const SPEED = { desktop: 150, mobile: 100 } as Record<string, number>; // layout units per second
const TAIL = { desktop: 64, mobile: 38 } as Record<string, number>; // tail length, layout units
const PING = 0.9; // seconds
const RIM = 5; // layout units past a node's disc (just outside its ring) where pulses start and land

// Eases in and out, but keeps some speed at the ends so a pulse does not linger under a node's disc.
const easeInOut = (p: number) => 0.3 * p + 0.7 * (0.5 - 0.5 * Math.cos(Math.PI * p));
const f1 = (v: number) => Math.round(v * 10) / 10;

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** One SVG layout (desktop or phone): its elements and the per-frame drawing. */
function makeView(svg: SVGSVGElement, fx: SVGSVGElement, data: Data) {
  const name = svg.dataset.layout!;
  const L = data.layouts[name];
  const index = new Map(data.nodes.map((n, i) => [n.id, i]));
  const nodeEls = data.nodes.map((n) => svg.querySelector<SVGAElement>(`[data-node="${CSS.escape(n.id)}"]`)!);
  const halos = nodeEls.map((a) => a.querySelector<SVGCircleElement>(".rg-halo")!);
  const pings = nodeEls.map((a) => a.querySelector<SVGCircleElement>(".rg-ping")!);
  const edgeEls = [...svg.querySelectorAll<SVGPathElement>(".rg-edge")];
  const tagEls = [...svg.querySelectorAll<SVGTextElement>(".rg-etag")].map((t) => ({ el: t, edge: Number(t.dataset.edge) }));
  const ends = data.edges.map((e) => [index.get(e.a)!, index.get(e.b)!] as const);
  const pos: (Pt & { r: number })[] = L.nodes.map(([x, y, r]) => ({ x, y, r }));
  const pingAt = data.nodes.map(() => -Infinity);
  const prefix = name === "desktop" ? "rgd" : "rgm";

  // The pulse pool: each a gradient tail, a glow and a head, hidden until used. They live in the overlay SVG (.rg-fx).
  const layer = fx.querySelector(".rg-pulses")!;
  const defs = fx.querySelector("defs")!;
  const pulses = Array.from({ length: POOL }, (_, k) => {
    const grad = svgEl("linearGradient", { id: `${prefix}-p${k}`, gradientUnits: "userSpaceOnUse" });
    const s0 = svgEl("stop", { offset: 0, "stop-opacity": 0 });
    const s1 = svgEl("stop", { offset: 1, "stop-opacity": 0.95 });
    grad.append(s0, s1);
    defs.append(grad);
    const g = svgEl("g", { class: "rg-pulse", visibility: "hidden" });
    const tail = svgEl("path", { class: "rg-pulse-tail", stroke: `url(#${prefix}-p${k})` });
    const glow = svgEl("circle", { class: "rg-pulse-glow", r: name === "desktop" ? 15 : 10, fill: `url(#${prefix}-glow)` });
    const head = svgEl("circle", { class: "rg-pulse-head", r: name === "desktop" ? 2.3 : 1.8 });
    g.append(tail, glow, head);
    layer.append(g);
    return { g, grad, stops: [s0, s1], parts: [tail, glow, head], tail, glow, head, job: null as Pulse | null };
  });

  const curveOf = (e: number) => {
    const [i, j] = ends[e];
    const a = pos[i];
    const b = pos[j];
    return { a, c: control(a, b, L.bends[e]), b };
  };
  const restLength = data.edges.map((_, e) => {
    const [i, j] = ends[e];
    const [a, b] = [L.nodes[i], L.nodes[j]];
    const A = { x: a[0], y: a[1] };
    const B = { x: b[0], y: b[1] };
    return qLength(A, control(A, B, L.bends[e]), B);
  });

  /** Positions, edges and edge tags for time t (seconds); `still` puts everything at rest. */
  const place = (t: number, still = false) => {
    L.nodes.forEach(([x, y], i) => {
      const amp = data.nodes[i].kind === "owner" ? L.drift * 0.4 : L.drift;
      const [dx, dy] = still ? [0, 0] : drift(i, t, amp);
      pos[i].x = x + dx;
      pos[i].y = y + dy;
      nodeEls[i].setAttribute("transform", `translate(${f1(pos[i].x)} ${f1(pos[i].y)})`);
      const breathe = still ? 1 : 1 + 0.07 * Math.sin(t * 1.25 + i * 1.7);
      halos[i].setAttribute("transform", `scale(${breathe.toFixed(3)})`);
    });
    edgeEls.forEach((el, e) => {
      const { a, c, b } = curveOf(e);
      el.setAttribute("d", `M${f1(a.x)} ${f1(a.y)}Q${f1(c.x)} ${f1(c.y)} ${f1(b.x)} ${f1(b.y)}`);
    });
    for (const { el, edge } of tagEls) {
      const { a, c, b } = curveOf(edge);
      const m = qPoint(a, c, b, 0.5);
      el.setAttribute("x", String(f1(m.x)));
      el.setAttribute("y", String(f1(m.y)));
    }
  };

  /** The pings: a ring that widens and fades where a pulse arrived. Only rings in flight are touched. */
  const drawPings = (t: number) => {
    pingAt.forEach((at, i) => {
      const age = t - at;
      if (age >= 0 && age < PING) {
        const p = age / PING;
        pings[i].setAttribute("r", f1(pos[i].r + 4 + 16 * (1 - (1 - p) ** 3)).toString());
        pings[i].style.opacity = String(0.75 * (1 - p));
      } else if (pings[i].style.opacity) {
        pings[i].style.opacity = "";
        pingAt[i] = -Infinity;
      }
    });
  };

  /** Pulses in flight at time t; `arrived` hears of each pulse that reached its node this frame. */
  const drawPulses = (t: number, arrived: (node: number, edge: number) => void) => {
    for (const p of pulses) {
      const job = p.job;
      if (!job) continue;
      const prog = (t - job.start) / job.duration;
      if (prog >= 1) {
        p.job = null;
        p.g.setAttribute("visibility", "hidden");
        const node = ends[job.edge][job.reverse ? 0 : 1];
        pingAt[node] = t;
        arrived(node, job.edge);
        continue;
      }
      const curve = curveOf(job.edge);
      const [a, c, b] = job.reverse ? [curve.b, curve.c, curve.a] : [curve.a, curve.c, curve.b];
      // A pulse leaves from the rim of its start node's disc and lands on the rim of the end node's, so it is never
      // hidden under a disc (curve parameter as a stand-in for arc length: the curves bend gently).
      const len = restLength[job.edge];
      const [from0, to0] = job.reverse ? [ends[job.edge][1], ends[job.edge][0]] : ends[job.edge];
      const t0 = Math.min(0.4, (pos[from0].r + RIM) / len);
      const t1 = Math.max(0.6, 1 - (pos[to0].r + RIM) / len);
      const e = t0 + (t1 - t0) * easeInOut(Math.max(0, prog));
      const span = TAIL[name] / len;
      const from = Math.max(t0, e - span);
      let d = "";
      for (let k = 0; k <= 8; k++) {
        const q = qPoint(a, c, b, from + ((e - from) * k) / 8);
        d += `${k ? "L" : "M"}${f1(q.x)} ${f1(q.y)}`;
      }
      const head = qPoint(a, c, b, e);
      const tail = qPoint(a, c, b, from);
      p.tail.setAttribute("d", d);
      p.grad.setAttribute("x1", String(f1(tail.x)));
      p.grad.setAttribute("y1", String(f1(tail.y)));
      p.grad.setAttribute("x2", String(f1(head.x)));
      p.grad.setAttribute("y2", String(f1(head.y)));
      // Fade in over the first tenth and out over the last. Set on each part, not the group: a translucent group
      // would be drawn offscreen and composited every frame.
      const o = Math.min(1, prog / 0.1, (1 - prog) / 0.12).toFixed(2);
      for (const el of p.parts) el.style.opacity = o;
      const at = `translate(${f1(head.x)} ${f1(head.y)})`;
      p.glow.setAttribute("transform", at);
      p.head.setAttribute("transform", at);
    }
  };

  const launch = (job: Pulse) => {
    const p = pulses.find((x) => !x.job);
    if (!p) return;
    p.job = job;
    const kind = data.edges[job.edge].kind;
    p.g.setAttribute("class", `rg-pulse k-${kind}`);
    for (const s of p.stops) s.setAttribute("class", `rg-stop-${kind === "merged" ? "merged" : kind === "shares" ? "relay" : "glow"}`);
    for (const el of p.parts) el.style.opacity = "0";
    p.g.setAttribute("visibility", "visible");
  };

  const clearPulses = () => {
    for (const p of pulses) {
      p.job = null;
      p.g.setAttribute("visibility", "hidden");
    }
    pingAt.fill(-Infinity);
    for (const c of pings) c.style.opacity = "";
  };

  return { name, svg, L, pos, nodeEls, place, drawPings, drawPulses, launch, clearPulses, duration: (e: number) => restLength[e] / SPEED[name] };
}

type View = ReturnType<typeof makeView>;

export function initRunGraph(root: HTMLElement) {
  const raw = root.querySelector("[data-graph-data]")?.textContent ?? "";
  let data: Data;
  try {
    data = JSON.parse(raw) as Data;
  } catch {
    root.dataset.graphMode = "none";
    return;
  }
  if (data.nodes.length < 2) {
    root.dataset.graphMode = "none"; // nothing to animate (the motion gate starts at once)
    return;
  }
  const views = [...root.querySelectorAll<SVGSVGElement>("svg[data-layout]")].map((svg) =>
    makeView(svg, root.querySelector<SVGSVGElement>(`svg[data-fx="${svg.dataset.layout}"]`)!, data),
  );
  const phone = matchMedia("(max-width: 900px)");
  const current = () => views.find((v) => v.name === (phone.matches ? "mobile" : "desktop")) ?? views[0];
  let view: View = current();
  const panels = new Map([...root.querySelectorAll<HTMLElement>("[data-panel]")].map((p) => [p.dataset.panel!, p]));
  const neighbours = new Map(data.nodes.map((n) => [n.id, new Set<string>([n.id])]));
  for (const e of data.edges) {
    neighbours.get(e.a)!.add(e.b);
    neighbours.get(e.b)!.add(e.a);
  }

  // ---- Readout and highlight -------------------------------------------------------------------------------------
  let shown = "default";
  let hovered: string | null = null;
  let focused: string | null = null;
  const setActive = () => {
    const id = hovered ?? focused;
    const key = id ?? "default";
    if (key === shown) return;
    shown = key;
    for (const [k, p] of panels) p.hidden = k !== key;
    if (id) root.dataset.active = id;
    else delete root.dataset.active;
    const near = id ? neighbours.get(id)! : new Set<string>();
    for (const v of views) {
      v.nodeEls.forEach((el, i) => {
        el.classList.toggle("is-on", near.has(data.nodes[i].id));
        el.classList.toggle("is-active", data.nodes[i].id === id);
      });
      v.svg.querySelectorAll<SVGElement>(".rg-edge, .rg-etag").forEach((el) => {
        const e = data.edges[Number(el.dataset.edge)];
        el.classList.toggle("is-on", !!id && (e.a === id || e.b === id));
      });
    }
  };

  // ---- Pointer: the nearest node within reach, so small nodes are easy to hit --------------------------------------
  let rect: DOMRect | null = null;
  const forget = () => (rect = null);
  addEventListener("scroll", forget, { passive: true });
  addEventListener("resize", forget);
  const nodeAt = (e: PointerEvent | MouseEvent, touch: boolean) => {
    rect ??= view.svg.getBoundingClientRect();
    const p = toViewBox(e.clientX, e.clientY, rect, { w: view.L.w, h: view.L.h });
    // Hit radii are in CSS pixels: convert them to layout units.
    const i = pick(
      view.pos.map((n) => ({ x: n.x / p.scale, y: n.y / p.scale, r: n.r / p.scale })),
      p.x / p.scale,
      p.y / p.scale,
      { touch },
    );
    return i < 0 ? null : data.nodes[i].id;
  };
  let lastPointer = "mouse";
  for (const v of views) {
    v.svg.addEventListener("pointermove", (e) => {
      lastPointer = e.pointerType;
      if (e.pointerType === "touch") return;
      const id = nodeAt(e, false);
      if (id !== hovered) {
        hovered = id;
        v.svg.style.cursor = id ? "pointer" : "";
        setActive();
      }
    });
    v.svg.addEventListener("pointerdown", (e) => (lastPointer = e.pointerType));
    v.svg.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch") return;
      hovered = null;
      setActive();
    });
    // A click or tap near a node, not on it, still reaches it. Touch has no hover: the first tap shows the readout,
    // a second tap on the same node follows its link.
    v.svg.addEventListener("click", (e) => {
      const touch = lastPointer === "touch" || lastPointer === "pen";
      const onLink = (e.target as Element).closest<SVGAElement>(".rg-node");
      const id = onLink?.dataset.node ?? nodeAt(e, touch);
      if (!id) {
        if (touch && hovered) {
          hovered = null;
          setActive();
        }
        return;
      }
      if (touch && hovered !== id) {
        e.preventDefault();
        hovered = id;
        setActive();
        return;
      }
      const link = v.nodeEls[data.nodes.findIndex((n) => n.id === id)];
      if (!onLink) {
        e.preventDefault();
        if (link.getAttribute("target") === "_blank") window.open(link.href.baseVal, "_blank", "noopener");
        else goToRun(id);
        return;
      }
      if (data.nodes.find((n) => n.id === id)?.repo) {
        e.preventDefault();
        goToRun(id);
      }
    });
    v.nodeEls.forEach((el, i) => {
      el.addEventListener("focus", () => {
        focused = data.nodes[i].id;
        setActive();
      });
      el.addEventListener("blur", () => {
        if (focused === data.nodes[i].id) focused = null;
        setActive();
      });
    });
  }

  /** A repo node leads to its run tile: scrolled to, lit for a moment, and given focus for keyboard users. */
  const goToRun = (id: string) => {
    const repo = data.nodes.find((n) => n.id === id)?.repo;
    const tile = repo ? document.querySelector<HTMLElement>(`#runs .tile[data-repo="${CSS.escape(repo)}"]`) : null;
    if (!tile) {
      location.hash = "#runs";
      return;
    }
    tile.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    tile.classList.add("rg-target");
    setTimeout(() => tile.classList.remove("rg-target"), 1800);
    const first = tile.querySelector<HTMLElement>("a[href]");
    first?.focus({ preventScroll: true });
  };

  // ---- Loop ----------------------------------------------------------------------------------------------------
  let reduced = prefersReducedMotion();
  let inView = true;
  let running = false;
  let raf = 0;
  let last = 0;
  let clock = 0; // animation seconds, paused while the loop is off
  const scheduler = createScheduler(
    data.edges.map((e) => (e.kind === "shares" ? 0 : e.weight)),
    { rate: 4, seed: 4563, minGap: 0.3, maxActive: POOL - 3, duration: (e) => view.duration(e) },
  );
  // A pulse that reaches a repo sometimes relays along one of its shared-stack edges to the repo it shares with:
  // decoration on a real relation (never on a pair that shares nothing), seeded so every visit plays the same way.
  const relayRand = mulberry32(7);
  const sharesOf = data.nodes.map((n) => data.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.kind === "shares" && (e.a === n.id || e.b === n.id)));
  const arrived = (node: number, edge: number) => {
    if (data.edges[edge].kind === "shares") return;
    const out = sharesOf[node];
    if (!out.length || relayRand() > 0.4) return;
    const { e, i } = out[Math.floor(relayRand() * out.length)];
    view.launch({ edge: i, start: clock, duration: view.duration(i) * 0.9, reverse: e.b === data.nodes[node].id });
  };
  const markReady = () => {
    if (!("graphReady" in root.dataset)) root.dataset.graphReady = "";
  };
  // The drift moves a node about 2 layout units a second and a halo breathes by under 1% a tenth of a second, so the
  // whole-graph update (every node, edge and halo: the costly part, it repaints the whole SVG) runs at 10 Hz, a
  // quarter of a pixel per step. Pulses and pings touch only their own small elements and run every frame.
  const GEOMETRY_EVERY = 0.1; // s
  let placedAt = -Infinity;
  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    const dt = last ? Math.min(now - last, 50) / 1000 : 0;
    last = now;
    clock += dt;
    for (const job of scheduler.until(clock)) view.launch(job);
    if (clock - placedAt >= GEOMETRY_EVERY || clock < placedAt) {
      placedAt = clock;
      view.place(clock);
    }
    view.drawPings(clock);
    view.drawPulses(clock, arrived);
    markReady();
    raf = requestAnimationFrame(frame);
  };
  const update = () => {
    const run = !reduced && inView && !document.hidden;
    if (run !== running) {
      running = run;
      last = 0;
      if (run) raf = requestAnimationFrame(frame);
      else {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        if (reduced) {
          // Back to the static frame, in this same task: no loop, no further frame.
          for (const v of views) {
            v.clearPulses();
            v.place(0, true);
          }
        }
      }
    }
    // Not animating (off screen, hidden tab, reduced motion): the static frame is already the graph, so it is ready.
    if (!running) markReady();
  };
  phone.addEventListener("change", () => {
    view.clearPulses();
    view.place(0, true);
    view = current();
    rect = null;
  });
  const io = new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    update();
  });
  io.observe(root);
  document.addEventListener("visibilitychange", update);
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => {
    reduced = e.matches;
    update();
  });
  root.dataset.graphMode = "svg";
}
