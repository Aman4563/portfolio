import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { distPages, parsePage } from "./dist";

// The data-src values the site uses: one per data file a number can come from, and "simulation" for figures worked out
// by the page itself, which are always labelled as simulated.
const ALLOWED = ["fixes", "github", "projects", "resume", "simulation", "skills"];

const SKIP = new Set(["SCRIPT", "STYLE"]);

/** Text nodes with a digit whose nearest data-src ancestor is missing or not in the allowed set. */
function unmarkedDigits(doc: Document): string[] {
  const bad: string[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) {
        if (!SKIP.has((child as Element).tagName)) walk(child);
      } else if (child.nodeType === 3 && /[0-9]/.test(child.textContent ?? "")) {
        const parent = child.parentElement;
        const src = parent?.closest("[data-src]")?.getAttribute("data-src");
        if (!src || !ALLOWED.includes(src)) {
          bad.push(`<${parent?.tagName.toLowerCase()}> "${(child.textContent ?? "").trim().slice(0, 60)}" (data-src: ${src ?? "none"})`);
        }
      }
    }
  };
  walk(doc.documentElement);
  return bad;
}

describe("provenance", () => {
  const pages = distPages();

  it("builds the home, 404 and OG pages", () => {
    expect(pages).toEqual(expect.arrayContaining(["index.html", "404.html", "og/index.html"]));
  });

  it.each(pages)("%s: every text node with a digit sits under an allowed data-src", (page) => {
    expect(unmarkedDigits(parsePage(page))).toEqual([]);
  });

  it.each(pages)("%s: every data-src value is in the allowed set", (page) => {
    const values = Array.from(parsePage(page).querySelectorAll("[data-src]")).map((e) => e.getAttribute("data-src"));
    expect(values.filter((v) => !ALLOWED.includes(v ?? ""))).toEqual([]);
  });

  it("the allowed set is exactly the set the home page uses (no stale entries)", () => {
    const values = new Set(Array.from(parsePage("index.html").querySelectorAll("[data-src]")).map((e) => e.getAttribute("data-src")));
    expect([...values].sort()).toEqual(ALLOWED);
  });

  it("every simulated figure says so near it", () => {
    for (const e of Array.from(parsePage("index.html").querySelectorAll('[data-src="simulation"]')))
      expect(e.closest(".H, .card, article, section, .wash")?.textContent, e.outerHTML.slice(0, 80)).toMatch(/simulat/i);
  });

  it("every data file in content/ names its source", () => {
    const files = readdirSync("content").filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    const missing = files.filter((f) => {
      const source = (JSON.parse(readFileSync(`content/${f}`, "utf8")) as { source?: unknown }).source;
      return typeof source !== "string" || source.trim() === "";
    });
    expect(missing).toEqual([]);
  });
});
