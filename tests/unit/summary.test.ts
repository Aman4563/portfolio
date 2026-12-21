import { describe, expect, it } from "vitest";
import { loadGithub, loadPolicy, loadRepos, loadResume } from "../../src/lib/content";
import { isCopySafe } from "../../src/lib/copy";
import { durationLabel, summaryText } from "../../src/lib/summary";

const now = new Date("2026-12-21T09:00:00Z");
const text = summaryText(loadResume(), loadRepos(), loadGithub(), now);

describe("summaryText", () => {
  it("starts with the name and carries the facts", () => {
    expect(text.startsWith("Aman Yadav")).toBe(true);
    expect(text).toContain("since Feb 2024 (2 yr 10 mo)");
    expect(text).toContain("Gurugram, India");
    expect(text).toContain("amanyadavmhow2@gmail.com");
    expect(text).toContain("Ethara AI");
    expect(text).toContain("/resume/aman-yadav-resume.pdf");
  });
  it("lists the four project titles and the four metrics", () => {
    for (const t of ["finresearch", "Lumen AI Notes", "Multi-modal chatbot", "This portfolio"]) expect(text).toContain(t);
    for (const f of ["98%", "$100K+", "30%", "50%+"]) expect(text).toContain(f);
  });
  it("contains no banned word", () => {
    expect(isCopySafe(text, loadPolicy())).toBe(true);
  });
});

describe("durationLabel", () => {
  it("counts whole months", () => {
    expect(durationLabel("2024-02", now)).toBe("2 yr 10 mo");
    expect(durationLabel("2024-02", new Date("2027-02-01T00:00:00Z"))).toBe("3 yr 0 mo");
  });
});
