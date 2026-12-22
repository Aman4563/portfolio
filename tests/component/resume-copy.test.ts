import { describe, expect, it, vi } from "vitest";
import Contact from "../../src/components/Contact.astro";
import Experience from "../../src/components/Experience.astro";
import TopBar from "../../src/components/TopBar.astro";
import { renderDoc } from "./render";

// Synthetic resume values, for these renders only: not open to roles, a different PDF path, shifted role dates.
vi.mock("../../src/lib/content.ts", async (orig) => {
  const real: any = await orig();
  const r = real.loadResume();
  return {
    ...real,
    loadResume: () => ({
      ...r,
      openToRoles: false,
      resumePdf: "/resume/test-copy.pdf",
      roles: [
        { ...r.roles[0], start: "2025-06" },
        { ...r.roles[1], start: "2023-01", end: "2025-05" },
      ],
    }),
  };
});

const sections = [
  { id: "intro", label: "Intro", index: 0 },
  { id: "runs", label: "Runs", nav: "Work", index: 1 },
  { id: "contact", label: "Contact", nav: "Contact", index: 2 },
];

describe("copy that comes from resume.json", () => {
  it("Contact says 'Open to new roles' only when resume.openToRoles is true", async () => {
    const doc = await renderDoc(Contact, { index: 5 });
    expect(doc.querySelector("#contact")?.textContent).not.toContain("Open to new roles");
    expect(doc.querySelector("#contact .intro")).toBeNull();
  });

  it("Experience derives 'since …, after …' from the role dates (end month inclusive)", async () => {
    const doc = await renderDoc(Experience, { index: 4 });
    expect(doc.querySelector("#experience .intro")?.textContent).toBe(
      "AI Research Engineer at Ethara AI since Jun 2025, after 2 years 5 months as a Software Engineer, AI/ML.",
    );
  });

  it("the top bar links resume.resumePdf", async () => {
    const doc = await renderDoc(TopBar, { sections });
    const links = [...doc.querySelectorAll("header a")].filter((a) => a.textContent === "Resume");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/resume/test-copy.pdf"]);
  });
});
