// Film grain for the page background: an inline SVG noise tile (fractal noise into alpha), white specks on the dark
// theme and ink specks on the light one. Static, tiled by CSS, never requested: it is a data URI of about 400 bytes.
export function grainTile(theme: "dark" | "light"): string {
  const v = theme === "dark" ? 1 : 0;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'>` +
    `<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/>` +
    `<feColorMatrix values='0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 0 ${v} 1.6 0 0 0 -.5'/></filter>` +
    `<rect width='160' height='160' filter='url(#g)'/></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E")}")`;
}
