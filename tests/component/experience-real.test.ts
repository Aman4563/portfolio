import { describe, expect, it } from "vitest";
import Experience from "../../src/components/Experience.astro";
import Contact from "../../src/components/Contact.astro";
import { renderDoc } from "./render";

describe("resume-derived copy with the real resume.json", () => {
  it("Experience: Apr 2025 start, after the 14 months from Feb 2024 to Mar 2025", async () => {
    const doc = await renderDoc(Experience, { index: 4 });
    expect(doc.querySelector("#experience .intro")?.textContent).toBe(
      "AI Research Engineer at Ethara AI since Apr 2025, after 14 months as a Software Engineer, AI/ML.",
    );
  });

  it("Contact: open to roles", async () => {
    const doc = await renderDoc(Contact, { index: 5 });
    expect(doc.querySelector("#contact .intro")?.textContent).toBe("Open to new roles.");
  });
});
