// Shared by the tests that read the built site. `npm test` runs after `npm run build` (see package.json and CI), so a
// missing dist/ is a failure, never a skip. DIST_DIR points the same tests at another copy of the build.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseHTML } from "linkedom";

export const DIST = process.env.DIST_DIR ?? "dist";

/** The files of the build whose name matches, as paths relative to dist/. */
export function distFiles(name: RegExp): string[] {
  if (!existsSync(join(DIST, "index.html"))) throw new Error(`${DIST}/index.html missing: run npm run build first`);
  return readdirSync(DIST, { recursive: true, encoding: "utf8" })
    .filter((f) => name.test(f))
    .sort();
}

/** Every page of the build ("index.html", "404.html", "og/index.html"). */
export const distPages = (): string[] => distFiles(/\.html$/);

export const readDist = (file: string): string => readFileSync(join(DIST, file), "utf8");

export const parsePage = (file: string): Document => parseHTML(readDist(file)).document as unknown as Document;
