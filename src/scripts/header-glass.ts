/**
 * Marks the header [data-scrolled] while the 1 px sentinel at the top of <body> is out of view, i.e. while page
 * content sits under the sticky header; the CSS blurs it only then. An IntersectionObserver, not a scroll listener:
 * it runs only when the state flips.
 */
export function initHeaderGlass(root: Document) {
  const header = root.querySelector<HTMLElement>(".site-header");
  const sentinel = root.querySelector<HTMLElement>("[data-scroll-sentinel]");
  if (!header || !sentinel || typeof IntersectionObserver !== "function") return;
  new IntersectionObserver(([e]) => header.toggleAttribute("data-scrolled", !e.isIntersecting)).observe(sentinel);
}
