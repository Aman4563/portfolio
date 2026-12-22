const RESET_MS = 2000;

/**
 * Wires the [data-copy] buttons under root: each copies its data-copy value, shows "Copied" for 2 s and announces it
 * in the [data-copy-status] region beside it, and only there. A button is wired once, whichever call reaches it first,
 * so overlapping roots never stack a second handler.
 */
export function initCopyEmail(root: ParentNode): void {
  for (const btn of root.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
    if ("copyBound" in btn.dataset) continue;
    btn.dataset.copyBound = "";
    const status = btn.parentElement?.querySelector<HTMLElement>("[data-copy-status]") ?? null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const say = (label: string, announce: string) => {
      btn.textContent = label;
      if (status) status.textContent = announce;
      clearTimeout(timer);
      timer = setTimeout(() => {
        btn.textContent = "Copy";
        if (status) status.textContent = "";
      }, RESET_MS);
    };
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy ?? "");
        say("Copied", "Email address copied");
      } catch {
        say("Copy", "Could not copy; select the address instead");
      }
    });
  }
}
