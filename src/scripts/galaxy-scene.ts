// Render loop and pointer interaction shared by the 2D and WebGL renderers of the embedding galaxy (Knowledge map).

/** What a renderer (three.js or 2D canvas) must provide. Coordinates are CSS pixels relative to the canvas. */
export interface Renderer {
  readonly canvas: HTMLCanvasElement;
  resize(width: number, height: number, dpr: number): void;
  render(view: View): void;
  /** Index of the point under (x, y), or -1. Uses the last rendered view. */
  pick(x: number, y: number): number;
  setColors(rgb: Float32Array): void;
  dispose(): void;
}

export interface View {
  rotX: number;
  rotY: number;
  hover: number;
}

/** Camera shared by both renderers so the 2D fallback matches the 3D view. */
export const FOV = 34; // degrees, vertical
/** Point diameter in CSS px at the cloud's centre depth: 7 px on a desktop-sized stage, smaller on phones. */
export const pointPx = (stageHeight: number) => 7 * Math.min(1, Math.max(0.7, stageHeight / 400));
/** Far enough that the bounding sphere, hovered points included, stays inside the stage at any rotation. */
export const cameraDistance = (radius: number) => (radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.04;
/** Steepest tilt a drag can reach, in radians. */
export const MAX_TILT = 1.3;

/**
 * Projects a point the way the three.js camera does: Euler XYZ rotation (about Y, then about X), camera on +z at
 * `camZ` looking at the origin, vertical field of view FOV. Returns CSS px in a w x h stage and the depth.
 */
export function projectPoint(x: number, y: number, z: number, rotX: number, rotY: number, camZ: number, w: number, h: number) {
  const [cy, sy, cx, sx] = [Math.cos(rotY), Math.sin(rotY), Math.cos(rotX), Math.sin(rotX)];
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const y2 = y * cx - z1 * sx;
  const depth = camZ - (y * sx + z1 * cx);
  const f = 1 / Math.tan(((FOV / 2) * Math.PI) / 180);
  return { x: ((x1 * f) / (w / h) / depth + 1) * 0.5 * w, y: (1 - (y2 * f) / depth) * 0.5 * h, depth };
}

export const radiusOf = (xyz: Float32Array) => {
  let r = 0;
  for (let i = 0; i < xyz.length; i += 3) r = Math.max(r, Math.hypot(xyz[i], xyz[i + 1], xyz[i + 2]));
  return r || 1;
};

const SPEED = 0.07; // radians per second: one turn in about 90 s
const TILT = 0.38;
/** The view the galaxy opens on (also drawn into the share card, src/pages/og.astro). */
export const START_VIEW = { rotX: TILT, rotY: 0.6 } as const;
const DRAG = 0.006; // radians per pixel
const CLICK_SLOP = 5; // px of movement before a press counts as a drag

export interface SceneHandle {
  setColors(rgb: Float32Array): void;
  clearHover(): void;
  /** Replaces the renderer in place: the new one draws the current view before the old canvas goes. */
  swap(next: Renderer): void;
  /** Reduced motion switched on or off mid-session: the rotation stops or resumes. */
  setReducedMotion(on: boolean): void;
  dispose(): void;
}

interface Options {
  reducedMotion: boolean;
  onHover(index: number, x: number, y: number): void;
  onOpen(index: number): void;
}

/**
 * Mounts the renderer's canvas in `stage` and drives it: slow auto-rotation, drag to orbit, hover and click.
 * Pointer events are read on the stage, so a renderer can be swapped without rewiring them.
 * The loop runs only while the stage is on screen and the tab is visible; under reduced motion it draws one frame
 * and then redraws only in response to the visitor (hover, drag, resize, colour change).
 */
export function runScene(stage: HTMLElement, first: Renderer, opts: Options): SceneHandle {
  let r = first;
  let reduced = opts.reducedMotion;
  const view: View = { ...START_VIEW, hover: -1 };
  let size = { w: 0, h: 0 };
  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
  let inView = true;
  let raf = 0; // pending frame id, 0 when none
  let looping = false;
  let last = 0;
  let press: { id: number; x: number; y: number; moved: number; touch: boolean } | null = null;

  const mount = (next: Renderer) => {
    next.canvas.setAttribute("aria-hidden", "true");
    next.canvas.className = "galaxy-canvas";
    stage.appendChild(next.canvas);
  };
  const draw = () => {
    if (size.w > 0 && size.h > 0) r.render(view);
  };
  const frame = (t: number) => {
    raf = 0;
    if (looping) {
      const dt = last ? Math.min(t - last, 50) / 1000 : 0;
      last = t;
      if (!press && view.hover < 0) view.rotY += SPEED * dt;
      raf = requestAnimationFrame(frame);
    }
    draw();
  };
  /** Redraw soon: the running loop picks it up, otherwise one coalesced frame. */
  const invalidate = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const update = () => {
    const run = !reduced && inView && !document.hidden;
    if (run === looping) return;
    looping = run;
    last = 0;
    if (run) invalidate();
    else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  mount(r);
  const fit = (width: number, height: number) => {
    const w = Math.round(width);
    const h = Math.round(height);
    if (w === 0 || h === 0 || (w === size.w && h === size.h)) return; // hidden (list view) or unchanged
    size = { w, h };
    r.resize(w, h, dpr());
    draw(); // synchronous: no extra frame under reduced motion
  };
  const ro = new ResizeObserver(([e]) => fit(e.contentRect.width, e.contentRect.height));
  ro.observe(stage);
  fit(stage.clientWidth, stage.clientHeight); // first frame now, before the galaxy reports ready
  const io = new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    update();
    // Back from the list view or from off screen with no loop running (reduced motion): repaint, in case the
    // browser dropped the hidden canvas's last frame.
    if (inView && !looping) draw();
  });
  io.observe(stage);
  document.addEventListener("visibilitychange", update);

  const local = (e: PointerEvent) => {
    const b = stage.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const setHover = (i: number, x: number, y: number) => {
    if (i !== view.hover) {
      view.hover = i;
      invalidate();
    }
    opts.onHover(i, x, y);
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    press = { id: e.pointerId, ...local(e), moved: 0, touch: e.pointerType === "touch" };
    stage.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const p = local(e);
    if (press && press.id === e.pointerId) {
      const dx = p.x - press.x;
      const dy = p.y - press.y;
      press.moved += Math.abs(dx) + Math.abs(dy);
      press.x = p.x;
      press.y = p.y;
      if (press.moved > CLICK_SLOP) {
        stage.classList.add("dragging");
        view.rotY += dx * DRAG;
        view.rotX = Math.max(-MAX_TILT, Math.min(MAX_TILT, view.rotX + dy * DRAG));
        if (view.hover >= 0) setHover(-1, p.x, p.y);
        invalidate();
      }
      return;
    }
    if (e.pointerType !== "touch") setHover(r.pick(p.x, p.y), p.x, p.y);
  };
  const up = (e: PointerEvent) => {
    if (!press || press.id !== e.pointerId) return;
    const wasClick = press.moved <= CLICK_SLOP;
    const touch = press.touch;
    press = null;
    stage.classList.remove("dragging");
    if (!wasClick) return;
    const p = local(e);
    const i = r.pick(p.x, p.y);
    // Touch has no hover: the first tap names a point, a second tap on it opens it.
    if (touch && i !== view.hover) return setHover(i, p.x, p.y);
    if (i >= 0) opts.onOpen(i);
  };
  const cancel = () => {
    press = null;
    stage.classList.remove("dragging");
  };
  const leave = (e: PointerEvent) => {
    if (e.pointerType !== "touch") setHover(-1, 0, 0);
  };
  stage.addEventListener("pointerdown", down);
  stage.addEventListener("pointermove", move);
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", cancel);
  stage.addEventListener("pointerleave", leave);

  update();

  return {
    setColors(rgb) {
      r.setColors(rgb);
      draw();
    },
    clearHover: () => setHover(-1, 0, 0),
    swap(next) {
      const old = r;
      r = next;
      if (size.w > 0 && size.h > 0) next.resize(size.w, size.h, dpr());
      mount(next); // on top of the old canvas, same box
      draw(); // same view, same frame: no jump
      old.dispose();
      old.canvas.remove();
    },
    setReducedMotion(on) {
      reduced = on;
      update();
    },
    dispose() {
      looping = false;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
      stage.removeEventListener("pointerdown", down);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerup", up);
      stage.removeEventListener("pointercancel", cancel);
      stage.removeEventListener("pointerleave", leave);
      r.dispose();
      r.canvas.remove();
    },
  };
}
