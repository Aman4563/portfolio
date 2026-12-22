import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCopySafeWith } from "../../src/lib/copy";
import { distPages, parsePage, readDist } from "./dist";

// The banned words come from the policy file, never from a list kept here.
const { bannedWords } = JSON.parse(readFileSync("content/policy.json", "utf8")) as { bannedWords: string[] };

// Galaxy point titles are excluded: a text node or label whose whole text is one of them is skipped, nothing else.
// They are source-material titles, filtered by isCopySafeWith when public/galaxy.json is built (tests/unit/galaxy.test.ts).
const galaxyTitles = new Set(
  (JSON.parse(readFileSync("public/galaxy.json", "utf8")) as { items: { title: string }[] }).items.map((i) => i.title.trim()),
);

const HIDDEN = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"]);
const ATTRS = ["alt", "title", "aria-label", "placeholder"];
const META = /^(description|og:|twitter:)/;

/** Everything a visitor or a search result can show: text nodes, labels, the title, meta descriptions and JSON-LD. */
function publicText(doc: Document): string {
  const parts: string[] = [];
  const add = (text: string) => {
    if (!galaxyTitles.has(text.trim())) parts.push(text);
  };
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
    expect(galaxyTitles.size).toBeGreaterThan(0);
  });

  it.each(distPages())("%s has no banned word", (page) => {
    const text = publicText(parsePage(page));
    expect(text.length).toBeGreaterThan(0);
    expect(findings(text)).toEqual([]);
  });

  // View-source too: island props are serialized into attributes, so a filter list passed as a prop would put the
  // words themselves into the page. Islands import content/policy.json into their JS instead.
  it.each(distPages())("%s raw HTML has no banned word", (page) => {
    expect(findings(readDist(page))).toEqual([]);
  });
});
