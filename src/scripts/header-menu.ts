/**
 * The top bar's disclosure menu, up to 1000 px (src/components/TopBar.astro). The button's aria-expanded is the one
 * piece of state; the CSS shows or hides the panel from it. The header's inline script already toggles it on a press
 * of the button and closes it when a link in the panel is followed, so the menu works before this module arrives (or
 * if it never does). This adds the rest: opening moves focus to the first section link; Escape closes and returns
 * focus to the button; clicking outside, tabbing out of the header, widening past 1000 px or any change of the hash
 * closes it. A modal dialog opened from the panel (Summary) leaves it open, so closing the dialog can return focus to
 * its opener there.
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

  // The inline script's capture listener on the header has already toggled the state by the time this runs.
  const onButton = () => {
    if (isOpen()) panel.querySelector<HTMLElement>("nav a")?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !isOpen() || root.querySelector("dialog[open]")) return;
    set(false);
    button.focus();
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
  header.addEventListener("focusout", onFocusOut);
  root.addEventListener("keydown", onKey);
  root.addEventListener("pointerdown", onPointer);
  compact.addEventListener("change", onWidth);
  addEventListener("hashchange", onHash);
  return () => {
    button.removeEventListener("click", onButton);
    header.removeEventListener("focusout", onFocusOut);
    root.removeEventListener("keydown", onKey);
    root.removeEventListener("pointerdown", onPointer);
    compact.removeEventListener("change", onWidth);
    removeEventListener("hashchange", onHash);
    set(false);
  };
}
