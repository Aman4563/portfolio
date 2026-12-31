import { describe, expect, it } from "vitest";
import { loadProjects } from "../../src/lib/content.ts";
import { projectsLine } from "../../src/lib/format.ts";
import type { Project } from "../../src/lib/schema.ts";

describe("the line above the projects", () => {
  const line = (changes: Partial<Record<string, Project["status"]>> = {}) => projectsLine(loadProjects().map((p) => ({ ...p, status: changes[p.id] ?? p.status })));

  it("counts what is done, what is in development, and the studies", () =>
    expect(line()).toBe("Three tools I designed and built, two more in development, and two studies I ran."));
  it("follows a changed status", () => {
    expect(line({ rbi: "Live" })).toBe("Four tools I designed and built, one more in development, and two studies I ran.");
    expect(line({ rbi: "Live", try: "Shipped, {tag}" })).toBe("Five tools I designed and built, and two studies I ran.");
    expect(line({ aud: "In development" })).toBe("Two tools I designed and built, three more in development, and two studies I ran.");
    expect(line({ aud: "In development", fin: "In development", lum: "In development" })).toBe("Five tools in development, and two studies I ran.");
  });
  it("writes a number it has no word for as a figure", () =>
    expect(projectsLine([...Array(8).fill({ kind: "tool", status: "Live" }), ...Array(11).fill({ kind: "study", status: "Finished" })])).toBe("8 tools I designed and built, and 11 studies I ran."));
  it("does not call an unfinished study one I ran", () => {
    expect(line({ sms: "In development" })).toBe("Three tools I designed and built, two more in development, one study I ran, and one study in development.");
  });
});
