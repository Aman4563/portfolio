// A demo's stylesheet travels in the demo's own file, so the page never carries it.
const added = new Set();
export function style(css) {
  if (added.has(css)) return;
  added.add(css);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets.push(sheet);
}
