const RESET_MS = 2000;

/** Wires every [data-copy] button: copies its data-copy value, shows "Copied" for 2 s. */
export function initCopyEmail(root: ParentNode): void {
  const status = root.querySelector<HTMLElement>("[data-copy-status]");
  for (const btn of root.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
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
