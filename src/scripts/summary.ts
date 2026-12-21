import { durationLabel } from "../lib/summary.ts";

/** Wires the top-bar #summary-open button and the dialog's Copy, Print and Close. */
export function initSummary(root: Document): void {
  const dialog = root.getElementById("summary-dialog");
  const opener = root.getElementById("summary-open");
  if (!(dialog instanceof HTMLDialogElement) || !opener) return;
  const pre = dialog.querySelector<HTMLElement>("[data-summary-text]")!;
  const body = dialog.querySelector<HTMLElement>(".sum-body")!;
  const status = dialog.querySelector<HTMLElement>("[data-summary-status]")!;
  const visual = dialog.querySelector<HTMLElement>("[data-summary-visual]")!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let text = pre.textContent ?? "";
  let was = pre.dataset.durationWas ?? "";

  const say = (msg: string) => {
    status.textContent = msg;
    visual.textContent = msg;
    clearTimeout(timer);
    timer = setTimeout(() => {
      status.textContent = "";
      visual.textContent = "";
    }, 3000);
  };

  /** The site rebuilds daily; refresh the duration so a long-open tab stays right. */
  const refreshDuration = () => {
    for (const el of dialog.querySelectorAll<HTMLElement>("[data-duration]")) {
      const label = durationLabel(el.dataset.since ?? "", new Date());
      if (label === was) continue;
      text = text.replace(`(${was})`, `(${label})`);
      el.textContent = label;
      was = label;
    }
  };

  opener.addEventListener("click", () => {
    refreshDuration();
    if (!dialog.open) dialog.showModal();
  });
  dialog.addEventListener("close", () => opener.focus());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.querySelector("[data-summary-close]")?.addEventListener("click", () => dialog.close());
  dialog.querySelector("[data-summary-print]")?.addEventListener("click", () => window.print());
  dialog.querySelector("[data-summary-copy]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      say("Copied");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(body);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      say("Could not copy; the text is selected, press Ctrl+C");
    }
  });
}
