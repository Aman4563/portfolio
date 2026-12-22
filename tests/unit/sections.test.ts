import { describe, expect, it } from "vitest";
import { loadGithub, loadPolicy } from "../../src/lib/content";
import { pageSections } from "../../src/lib/sections";

const gh = loadGithub();
const policy = loadPolicy();

describe("pageSections", () => {
  it("lists every section that renders, numbered from 00 (the intro) without gaps", () => {
    const s = pageSections(gh, policy);
    expect(s.map((x) => x.id)).toEqual(["intro", "runs", "activity", "open-source", "experience", "contact"]);
    expect(s.map((x) => x.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(s.filter((x) => x.nav).map((x) => x.nav)).toEqual(["Work", "Activity", "Open source", "Experience", "Contact"]);
  });

  it("drops open source with no merged external PR that passes the copy filter, and renumbers", () => {
    const s = pageSections({ ...gh, externalPrs: [] }, policy);
    expect(s.map((x) => x.id)).toEqual(["intro", "runs", "activity", "experience", "contact"]);
    expect(s.map((x) => x.index)).toEqual([0, 1, 2, 3, 4]);
  });

  it("drops activity when the window has no commits", () => {
    const s = pageSections({ ...gh, commits: [] }, policy);
    expect(s.map((x) => x.id)).not.toContain("activity");
    expect(s.map((x) => x.index)).toEqual([0, 1, 2, 3, 4]);
  });
});
