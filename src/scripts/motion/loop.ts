// The one shared requestAnimationFrame loop. It runs only while some task wants frames, and never while the tab is
// hidden; a task returns false when it is done.
export type Task = (now: number) => boolean;

const tasks = new Set<Task>();
let frame = 0;

function tick(now: number) {
  frame = 0;
  for (const t of [...tasks]) if (!t(now)) tasks.delete(t);
  wake();
}

function wake() {
  if (!frame && tasks.size && !document.hidden) frame = requestAnimationFrame(tick);
}

function onVisibility() {
  if (document.hidden && frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  } else wake();
}

/** Runs `task` once per frame from the next frame until it returns false or is removed. */
export function add(task: Task) {
  tasks.add(task);
  wake();
}

export function remove(task: Task) {
  tasks.delete(task);
}

export function start(): () => void {
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    tasks.clear();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
}

/** Whether an element's top edge was below the viewport at start: only those may be given a start state. */
export type Below = (el: Element) => boolean;

/** Measured on the spot, for a module started on its own. */
export const belowNow: Below = (el) => el.getBoundingClientRect().top >= window.innerHeight;

/**
 * One read pass over every element matching `selectors`, done before any module writes to the page, so starting the
 * layer costs a single layout instead of one forced layout per module.
 */
export function measureFold(root: Document, selectors: string[]): Below {
  const h = window.innerHeight;
  const below = new Set<Element>();
  for (const el of root.querySelectorAll(selectors.join(","))) if (el.getBoundingClientRect().top >= h) below.add(el);
  return (el) => below.has(el);
}

export const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

/** Share of the remaining distance to close after `dt` ms when easing with time constant `tau`: the same feel at any
 *  frame rate (a slow frame simply closes more of the gap). */
export const follow = (dt: number, tau: number) => 1 - Math.exp(-Math.max(0, dt) / tau);
