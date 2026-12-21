import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE } from "../../astro.config.mjs";
import { DIST, parsePage, readDist } from "./dist";

const resume = JSON.parse(readFileSync("content/resume.json", "utf8")) as { linkedin: string };
const home = `${SITE}/`;

const meta = (doc: Document, key: string) =>
  doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute("content") ?? null;

describe("site URL", () => {
  it("is one constant, the canonical production origin", () => {
    expect(SITE).toBe("https://aman-yadav-ai.vercel.app");
  });

  it("matches the portfolio's own live-demo link in content/repos.json (the one copy outside the config)", () => {
    const repos = JSON.parse(readFileSync("content/repos.json", "utf8")) as { repos: { name: string; live?: { url: string } }[] };
    expect(repos.repos.find((r) => r.name === "portfolio")?.live?.url).toBe(SITE);
  });
});

describe("home page head", () => {
  const doc = parsePage("index.html");

  it("has a canonical link to the site root and is indexable", () => {
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(home);
    expect(meta(doc, "robots")).toBeNull();
    expect(doc.title).toContain("Aman Yadav");
    expect(meta(doc, "description")?.length).toBeGreaterThan(50);
  });

  it("has Open Graph tags with an absolute 1200x630 image", () => {
    expect(meta(doc, "og:type")).toBe("website");
    expect(meta(doc, "og:url")).toBe(home);
    expect(meta(doc, "og:title")).toBeTruthy();
    expect(meta(doc, "og:description")).toBeTruthy();
    expect(meta(doc, "og:image")).toBe(`${SITE}/og.png`);
    expect(meta(doc, "og:image:width")).toBe("1200");
    expect(meta(doc, "og:image:height")).toBe("630");
    expect(meta(doc, "og:image:alt")).toBeTruthy();
  });

  it("has Twitter card tags", () => {
    expect(meta(doc, "twitter:card")).toBe("summary_large_image");
    expect(meta(doc, "twitter:title")).toBe(meta(doc, "og:title"));
    expect(meta(doc, "twitter:description")).toBe(meta(doc, "og:description"));
    expect(meta(doc, "twitter:image")).toBe(`${SITE}/og.png`);
    expect(meta(doc, "twitter:image:alt")).toBe(meta(doc, "og:image:alt"));
  });

  it("links the favicon and the web manifest", () => {
    expect(doc.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe("/favicon.svg");
    expect(doc.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/site.webmanifest");
  });

  it("describes the owner as a JSON-LD Person", () => {
    const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
    expect(scripts).toHaveLength(1);
    expect(JSON.parse(scripts[0].textContent ?? "")).toEqual({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Aman Yadav",
      jobTitle: "AI Research Engineer",
      worksFor: { "@type": "Organization", name: "Ethara AI" },
      address: { "@type": "PostalAddress", addressLocality: "Gurugram", addressCountry: "IN" },
      email: "mailto:amanyadavmhow2@gmail.com",
      url: home,
      sameAs: ["https://github.com/Aman4563", resume.linkedin],
    });
  });
});

describe("other pages", () => {
  it("/og is noindex and has the OG card", () => {
    const doc = parsePage("og/index.html");
    expect(meta(doc, "robots")).toBe("noindex");
    expect(doc.querySelector("[data-og-card]")).not.toBeNull();
  });

  it("404 is noindex and links home", () => {
    const doc = parsePage("404.html");
    expect(meta(doc, "robots")).toBe("noindex");
    expect(doc.querySelector('main a[href="/"]')).not.toBeNull();
  });
});

describe("crawler files", () => {
  it("the sitemap lists only the home page", () => {
    const urls = [...readDist("sitemap-0.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(urls).toEqual([home]);
  });

  it("robots.txt allows crawling and points at the sitemap", () => {
    const robots = readDist("robots.txt");
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).not.toMatch(/^Disallow: \/\s*$/m);
    expect(robots).toContain(`Sitemap: ${SITE}/sitemap-index.xml`);
  });

  it("the web manifest names the site and its icon", () => {
    const m = JSON.parse(readDist("site.webmanifest")) as { name: string; icons: { src: string }[] };
    expect(m.name).toBe("Aman Yadav");
    expect(m.icons.map((i) => i.src)).toContain("/favicon.svg");
    expect(existsSync(join(DIST, "favicon.svg"))).toBe(true);
  });

  it("og.png is a 1200x630 PNG", () => {
    const png = readFileSync(join(DIST, "og.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
});
