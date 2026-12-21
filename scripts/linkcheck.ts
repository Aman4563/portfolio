// Checks every link in the build (run npm run build first): pages, assets and external URLs, with linkinator.
import { LinkChecker, LinkState, type LinkResult } from "linkinator";
import { SITE } from "../astro.config.mjs";

const PORT = 4330;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const checker = new LinkChecker();
const broken: LinkResult[] = [];
let checked = 0;
checker.on("link", (r: LinkResult) => {
  checked += 1;
  if (r.state === LinkState.BROKEN) broken.push(r);
});

const result = await checker.check({
  // The home page and the two pages nothing links to, relative to the served dist/.
  path: ["index.html", "404.html", "og/index.html"],
  serverRoot: "dist",
  port: PORT,
  recurse: true,
  concurrency: 8,
  timeout: 20_000,
  retry: true,
  retryErrors: true,
  retryErrorsCount: 3,
  retryErrorsJitter: 2000,
  // LinkedIn answers automated requests with HTTP 999 whether or not the page exists, so it cannot be checked here.
  linksToSkip: ["^https?://([a-z]+\\.)?linkedin\\.com/"],
  // Absolute links to the site itself (canonical, Open Graph, the portfolio's live-demo link) are checked against this
  // build, so they are verified before the site is deployed and always match what is about to ship.
  urlRewriteExpressions: [{ pattern: new RegExp(`^${escape(SITE)}`), replacement: `http://localhost:${PORT}` }],
});

const self = `http://localhost:${PORT}`;
const hosts = new Map<string, number>();
for (const l of result.links) {
  const host = !URL.canParse(l.url) ? "dist/ (local files)" : l.url.startsWith(self) ? `${SITE} (checked locally)` : new URL(l.url).host || new URL(l.url).protocol;
  hosts.set(host, (hosts.get(host) ?? 0) + 1);
}
console.log(`by host: ${[...hosts].map(([h, n]) => `${h} ${n}`).join(", ")}`);
for (const l of result.links.filter((x) => x.url.startsWith(self))) console.log(`  self ${l.status} ${l.url.replace(self, SITE)}`);
const skipped = result.links.filter((l) => l.state === LinkState.SKIPPED).map((l) => l.url);
console.log(`${checked} links checked, ${broken.length} broken, ${skipped.length} skipped${skipped.length ? `: ${[...new Set(skipped)].join(", ")}` : ""}`);
for (const b of broken) console.log(`BROKEN ${b.status ?? "-"} ${b.url}  (on ${b.parent ?? "?"})`);
process.exit(result.passed ? 0 : 1);
