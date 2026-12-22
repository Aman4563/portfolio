import { describe, expect, it } from "vitest";
import { loadGithub, loadPolicy, loadRepos, loadResume } from "../../src/lib/content";
import { isCopySafe } from "../../src/lib/copy";
import { durationLabel, durationWords, roleMonths, summaryText } from "../../src/lib/summary";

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

describe("role spans", () => {
  it("counts a role's months with the end month included", () => {
    expect(roleMonths("2024-02", "2025-03")).toBe(14);
    expect(roleMonths("2025-04", "2025-04")).toBe(1);
    expect(roleMonths("2023-01", "2025-05")).toBe(29);
  });
  it("shares its month arithmetic with durationLabel", () => {
    expect(durationLabel("2024-02", new Date(Date.UTC(2025, 3, 1)))).toBe("1 yr 2 mo");
  });
  it("writes a span out in words", () => {
    expect(durationWords(1)).toBe("1 month");
    expect(durationWords(14)).toBe("14 months");
    expect(durationWords(24)).toBe("2 years");
    expect(durationWords(29)).toBe("2 years 5 months");
    expect(durationWords(37)).toBe("3 years 1 month");
  });
});
