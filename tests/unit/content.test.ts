import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadFixes, loadGithub, loadPolicy, loadProjects, loadResume, loadSkills } from "../../src/lib/content.ts";
import { isCopySafe } from "../../src/lib/copy.ts";

const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
const read = (f: string) => JSON.parse(readFileSync(`content/${f}.json`, "utf8"));
const FILES = ["resume", "projects", "skills", "fixes"];

describe("content files", () => {
  const policy = loadPolicy();
  const resume = loadResume();
  const projects = loadProjects();
  const skills = loadSkills().areas.flatMap((a) => a.skills);

  it("has the right roles and location", () => {
    const role = (id: string) => resume.roles.find((r) => r.id === id)!;
    expect(role("are")).toMatchObject({ start: "2025-04", end: null });
    expect(role("swe")).toMatchObject({ start: "2024-02", end: "2025-03" });
    expect(role("are").bullets).toHaveLength(8);
    expect(role("swe").bullets).toHaveLength(9);
    expect(resume.location).toBe("Gurugram, India");
  });
  it("has seven projects, each with steps, a status and working media", () => {
    expect(projects.map((p) => p.id)).toEqual(["aud", "fin", "sms", "lum", "ans", "try", "rbi"]);
    for (const p of projects) {
      expect(p.steps.length, p.id).toBeGreaterThan(3);
      for (const f of p.faults) {
        expect(f.from, f.name).toBeLessThanOrEqual(f.to);
        expect(f.to, f.name).toBeLessThan(p.steps.length);
      }
      if (p.media) for (const ext of ["webp", "mp4", "webm"]) expect(statSync(`public/media/${p.media.video}.${ext}`).size).toBeGreaterThan(1000);
    }
    expect(projects.filter((p) => /develop/i.test(p.status)).map((p) => p.id)).toEqual(["try", "rbi"]);
  });
  it("has every skill once, 31 of them with a proof from a place it names", () => {
    expect(skills).toHaveLength(89);
    expect(new Set(skills.map((s) => s.name)).size).toBe(89);
    const proved = skills.filter((s) => s.used);
    expect(proved).toHaveLength(31);
    const places = new Set(loadSkills().places.map((p) => p.id));
    for (const s of proved) for (const [place, text] of Object.entries(s.used!)) expect(places.has(place) && text.length > 5, `${s.name} ${place}`).toBe(true);
  });
  it("shows only fixes that GitHub reports as merged", () => {
    const merged = new Set(loadGithub().merged.map((m) => m.u));
    for (const f of loadFixes()) expect(merged.has(`https://github.com/${f.repo}/pull/${f.number}`), f.repo).toBe(true);
  });
  it("uses no banned word", () => {
    for (const f of FILES) for (const s of strings(read(f))) expect(isCopySafe(s, policy), `${f}: ${s}`).toBe(true);
  });
  it("links only over https, never to a repository that must not be shown", () => {
    for (const s of FILES.flatMap((f) => strings(read(f)))) {
      if (/^http/.test(s)) expect(s).toMatch(/^https:\/\//);
      for (const r of policy.neverShow) expect(s).not.toContain(r);
    }
  });
  it("offers the resume that the site serves", () => expect(existsSync(`public${resume.resumePdf}`)).toBe(true));
});
