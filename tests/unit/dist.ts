// Shared by the tests that read the built site. `npm test` runs after `npm run build` (see package.json and CI), so a
// missing dist/ is a failure, never a skip. DIST_DIR points the same tests at another copy of the build.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseHTML } from "linkedom";

export const DIST = process.env.DIST_DIR ?? "dist";

/** Every page of the build, as paths relative to dist/ ("index.html", "404.html", "og/index.html"). */
export function distPages(): string[] {
  if (!existsSync(join(DIST, "index.html"))) throw new Error(`${DIST}/index.html missing: run npm run build first`);
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".html")) out.push(relative(DIST, p));
    }
  };
  walk(DIST);
  return out.sort();
}

export const readDist = (file: string): string => readFileSync(join(DIST, file), "utf8");

export const parsePage = (file: string): Document => parseHTML(readDist(file)).document as unknown as Document;
