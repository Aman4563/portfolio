export type Theme = "dark" | "light";

const STORAGE_KEY = "theme";

/** The browser UI colour (meta theme-color) for each theme: its --bg in src/styles/tokens.css. The head script in
 * src/layouts/Base.astro applies the light one for a stored light theme before first paint. */
export const THEME_COLOR: Record<Theme, string> = { dark: "#0a0b0d", light: "#f7f8fa" };

function current(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function render(button: HTMLButtonElement): void {
  // The label always names the theme the button switches to.
  const next: Theme = current() === "dark" ? "light" : "dark";
  button.setAttribute("aria-label", `Switch to ${next} theme`);
  button.textContent = next === "light" ? "Light" : "Dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[current()]);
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
