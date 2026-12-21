export type Theme = "dark" | "light";

const STORAGE_KEY = "theme";

function current(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function render(button: HTMLButtonElement): void {
  // The label always names the theme the button switches to.
  const next: Theme = current() === "dark" ? "light" : "dark";
  button.setAttribute("aria-label", `Switch to ${next} theme`);
  button.textContent = next === "light" ? "Light" : "Dark";
}

export function initThemeToggle(button: HTMLButtonElement): void {
  render(button);
  button.addEventListener("click", () => {
    const next: Theme = current() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable (private mode): theme still applies for this page.
    }
    render(button);
  });
  button.dataset.ready = "true";
}
