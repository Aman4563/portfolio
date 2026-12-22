import { describe, expect, it, vi } from "vitest";
import Index from "../../src/pages/index.astro";
import { renderDoc } from "./render";

// Synthetic snapshot for this render only: no merged external PR, so the open-source section does not render.
vi.mock("../../src/lib/content.ts", async (orig) => {
  const real: any = await orig();
  return { ...real, loadGithub: () => ({ ...real.loadGithub(), externalPrs: [] }) };
});

describe("navigation follows the sections that render", () => {
  it("every top-bar and rail link points at a section on the page", async () => {
    const doc = await renderDoc(Index);
    expect(doc.getElementById("open-source")).toBeNull();
    const hrefs = [...doc.querySelectorAll("header nav a, nav.rail a")].map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) expect(doc.querySelectorAll(`[id="${h.slice(1)}"]`), h).toHaveLength(1);
    expect(hrefs).not.toContain("#open-source");
  });

  it("rail numbers and section kickers count up without gaps", async () => {
    const doc = await renderDoc(Index);
    const rail = [...doc.querySelectorAll("nav.rail .rail-num")].map((n) => n.textContent);
    expect(rail).toEqual(["00", "01", "02", "03", "04"]);
    const kickers = [...doc.querySelectorAll("main section.section > .kicker")].map((k) => (k.textContent ?? "").slice(0, 2));
    expect(kickers).toEqual(["01", "02", "03", "04"]);
  });
});
