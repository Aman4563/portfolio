/**
 * The top bar's disclosure menu, up to 1000 px (src/components/TopBar.astro). The button's aria-expanded is the one
 * piece of state; the CSS shows or hides the panel from it. Opening moves focus to the first section link. Escape
 * closes and returns focus to the button; following a link, clicking outside, tabbing out of the header or widening
 * past 1000 px closes it. A modal dialog opened from the panel (Summary) leaves it open, so closing the dialog can
 * return focus to its opener there.
 */
export function initHeaderMenu(root: Document): () => void {
  const header = root.querySelector<HTMLElement>(".site-header");
  const button = header?.querySelector<HTMLButtonElement>(".menu-btn");
  const panel = button ? root.getElementById(button.getAttribute("aria-controls") ?? "") : null;
  if (!header || !button || !panel) return () => {};

  const compact = matchMedia("(max-width: 1000px)");
  const isOpen = () => button.getAttribute("aria-expanded") === "true";
  const inDialog = (n: EventTarget | null) => n instanceof Element && !!n.closest("dialog");
  const set = (open: boolean) => button.setAttribute("aria-expanded", String(open));

  const onButton = () => {
    if (isOpen()) return set(false);
    set(true);
    panel.querySelector<HTMLElement>("nav a")?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !isOpen() || root.querySelector("dialog[open]")) return;
    set(false);
    button.focus();
  };
  // A section link: the jump goes ahead and the panel gets out of its way.
  const onPanelClick = (e: MouseEvent) => {
    if ((e.target as Element).closest("nav a")) set(false);
  };
  // A press outside the panel and the button, including on the dimmed page below (the header's ::after).
  const onPointer = (e: PointerEvent) => {
    const t = e.target as Node;
    if (isOpen() && !inDialog(t) && !button.contains(t) && !panel.contains(t)) set(false);
  };
  const onFocusOut = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (isOpen() && to && !header.contains(to) && !inDialog(to)) set(false);
  };
  const onWidth = () => compact.matches || set(false);
  const onHash = () => set(false);

  button.addEventListener("click", onButton);
  panel.addEventListener("click", onPanelClick);
  header.addEventListener("focusout", onFocusOut);
  root.addEventListener("keydown", onKey);
  root.addEventListener("pointerdown", onPointer);
  compact.addEventListener("change", onWidth);
  addEventListener("hashchange", onHash);
  return () => {
    button.removeEventListener("click", onButton);
    panel.removeEventListener("click", onPanelClick);
    header.removeEventListener("focusout", onFocusOut);
    root.removeEventListener("keydown", onKey);
    root.removeEventListener("pointerdown", onPointer);
    compact.removeEventListener("change", onWidth);
    removeEventListener("hashchange", onHash);
    set(false);
  };
}
