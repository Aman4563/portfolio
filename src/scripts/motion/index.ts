// The motion layer. Everything here is an enhancement over complete server HTML: nothing starts hidden, and with
// reduced motion this returns before touching the page (and undoes itself if the visitor turns it on later). Fetched
// after the hero galaxy's first second, at idle (src/layouts/Base.astro). Its stylesheet (src/styles/motion.css) is part
// of the chunk and goes in last, so it follows global.css; a visitor without JavaScript or with reduced motion never
// gets it. It stays after a mid-session stop: every rule in it styles a state the script has undone by then, except its
// reduced-motion guards, which keep holding.
import css from "../../styles/motion.css?inline";
import { prefersReducedMotion } from "../../lib/motion-pref.ts";
import { measureFold, start, type Below } from "./loop.ts";
import { FOLD as REVEAL, init as reveal } from "./reveal.ts";
import { FOLD as COUNT, init as countup } from "./countup.ts";
import { FOLD as DECODE, init as decode } from "./decode.ts";
import { FOLD as TRACE, init as traces } from "./traces.ts";
import { FOLD as RIPPLE, init as ripple } from "./ripple.ts";
import { FOLD as GROW, init as grow } from "./grow.ts";
import { FOLD as TIMELINE, init as timeline } from "./timeline.ts";
import { init as rail } from "./rail.ts";
import { init as spotlight } from "./spotlight.ts";
import { init as magnetic } from "./magnetic.ts";

export function initMotion(root: Document): () => void {
  if (prefersReducedMotion()) return () => {};
  const html = root.documentElement;
  // Every read first, in one pass, then the modules only write.
  const below = measureFold(root, [REVEAL, COUNT, DECODE, TRACE, RIPPLE, GROW, TIMELINE]);
  const sheet = root.createElement("style");
  sheet.dataset.motionCss = "";
  sheet.textContent = css;
  root.head.append(sheet);
  const stop = start();
  // Ambient CSS loops (the glow) hold still while the tab is hidden.
  const onVisibility = () => html.toggleAttribute("data-motion-paused", root.hidden);
  root.addEventListener("visibilitychange", onVisibility);
  const inits: ((root: Document, below: Below) => () => void)[] = [
    reveal,
    countup,
    decode,
    traces,
    ripple,
    grow,
    timeline,
    rail,
    spotlight,
    magnetic,
  ];
  const cleanups = inits.map((init) => init(root, below));
  html.dataset.motion = "on";

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const onReduce = () => reduce.matches && cleanup();
  reduce.addEventListener("change", onReduce);
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    reduce.removeEventListener("change", onReduce);
    cleanups.forEach((c) => c());
    root.removeEventListener("visibilitychange", onVisibility);
    stop();
    delete html.dataset.motion;
    html.removeAttribute("data-motion-paused");
  };
  return cleanup;
}
