import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CSP } from "../../src/lib/csp.ts";
import { DATA_URL } from "../../src/lib/snapshot.ts";
import { distPages, parsePage } from "./dist";

const { headers } = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const rule = (name: string) => CSP.split("; ").find((r) => r.startsWith(`${name} `))?.slice(name.length + 1);

describe("content security policy", () => {
  it("allows scripts only from the site itself", () => {
    expect(rule("script-src")).toBe("'self'");
    expect(rule("default-src")).toBe("'none'");
  });
  it("lets the page talk to itself and the two GitHub addresses, nothing else", () => {
    expect(rule("connect-src")).toBe("'self' https://api.github.com https://raw.githubusercontent.com");
    expect(new URL(DATA_URL).origin).toBe("https://raw.githubusercontent.com");
  });
  it("is sent as a header on every address, with framing refused as well", () => {
    expect(headers[0].source).toBe("/(.*)");
    expect(headers[0].headers.find((h) => h.key === "Content-Security-Policy")?.value).toBe(`${CSP}; frame-ancestors 'none'`);
  });
  it.each(distPages())("%s carries it, before anything it applies to, and has no inline script", (page) => {
    const doc = parsePage(page);
    const all = Array.from(doc.head.children);
    const at = all.findIndex((e) => e.getAttribute("http-equiv") === "Content-Security-Policy");
    expect(all[at].getAttribute("content")).toBe(CSP);
    expect(all.findIndex((e) => ["SCRIPT", "LINK", "STYLE"].includes(e.tagName))).toBeGreaterThan(at);
    const inline = Array.from(doc.querySelectorAll("script:not([src])")).map((s) => s.getAttribute("type"));
    expect(inline.filter((t) => t !== "application/json" && t !== "application/ld+json")).toEqual([]);
    expect(Array.from(doc.querySelectorAll("*")).flatMap((e) => Array.from(e.attributes).filter((a) => /^on/.test(a.name)))).toEqual([]);
  });
});
