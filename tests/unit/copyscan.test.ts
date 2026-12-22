import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCopySafeWith } from "../../src/lib/copy";
import { distFiles, distPages, parsePage, readDist } from "./dist";

// The banned words come from the policy file, never from a list kept here.
const { bannedWords } = JSON.parse(readFileSync("content/policy.json", "utf8")) as { bannedWords: string[] };

const HIDDEN = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"]);
const ATTRS = ["alt", "title", "aria-label", "placeholder"];
const META = /^(description|og:|twitter:)/;

/** Everything a visitor or a search result can show: text nodes, labels, the title, meta descriptions and JSON-LD. */
function publicText(doc: Document): string {
  const parts: string[] = [];
  const add = (text: string) => parts.push(text);
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) {
        const el = child as Element;
        for (const a of ATTRS) if (el.hasAttribute(a)) add(el.getAttribute(a) ?? "");
        if (!HIDDEN.has(el.tagName)) walk(el);
      } else if (child.nodeType === 3) add(child.textContent ?? "");
    }
  };
  walk(doc.documentElement);
  for (const m of Array.from(doc.querySelectorAll("meta"))) {
    if (META.test(m.getAttribute("name") ?? m.getAttribute("property") ?? "")) parts.push(m.getAttribute("content") ?? "");
  }
  for (const s of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) parts.push(s.textContent ?? "");
  return parts.join("\n");
}

/** The banned words found in text, each with a little context. */
function findings(text: string): string[] {
  return bannedWords
    .filter((w) => !isCopySafeWith(text, [w]))
    .map((w) => {
      const at = text.search(new RegExp(`\\b${w}`, "i"));
      return `${w}: …${text.slice(Math.max(0, at - 40), at + 40).replace(/\s+/g, " ")}…`;
    });
}

describe("copy scan", () => {
  it("reads the banned words from content/policy.json", () => {
    expect(bannedWords.length).toBeGreaterThan(0);
  });

  it.each(distPages())("%s has no banned word", (page) => {
    const text = publicText(parsePage(page));
    expect(text.length).toBeGreaterThan(0);
    expect(findings(text)).toEqual([]);
  });

  // View-source too: the list of words itself must not be in the page. The browser's filter works from hashes.
  it.each(distPages())("%s raw HTML has no banned word", (page) => {
    expect(findings(readDist(page))).toEqual([]);
  });

  // The demos write their text from scripts, so the scripts are copy too.
  it.each(distFiles(/\.(js|css|json|webmanifest|xml|txt|svg)$/))("%s has no banned word", (file) => {
    expect(findings(readDist(file))).toEqual([]);
  });

  it.each([...distFiles(/\.(js|html|css)$/)])("%s mentions no private place", (file) => {
    expect(readDist(file)).not.toMatch(/\/Users\/|localhost|sourceMappingURL/);
  });
});

describe("README", () => {
  it("has no banned word", () => expect(findings(readFileSync("README.md", "utf8"))).toEqual([]));
});
