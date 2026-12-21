import { describe, expect, it } from "vitest";
import { loadPolicy, loadRepos, loadResume, loadSkills } from "../../src/lib/content";
import { isCopySafe } from "../../src/lib/copy";
import { readFileSync } from "node:fs";

const globToRegex = (g: string) =>
  new RegExp("^" + g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");

function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}

describe("content files", () => {
  const resume = loadResume();
  const skills = loadSkills();
  const repos = loadRepos();
  const policy = loadPolicy();

  it("parses all four files", () => {
    expect(resume.name).toBe("Aman Yadav");
    expect(skills.groups.length).toBeGreaterThan(0);
    expect(repos.length).toBe(4);
    expect(policy.login).toBe("Aman4563");
  });

  it("has the seven README groups with items carrying evidence", () => {
    expect(skills.groups.map((g) => g.name)).toEqual([
      "Languages",
      "AI / ML & Deep Learning",
      "LLM Training, Evaluation & Agents",
      "NLP & Computer Vision",
      "Voice AI & Real-Time",
      "Cloud, Inference & DevOps",
      "Databases & Vector Search",
    ]);
    const items = skills.groups.flatMap((g) => g.items);
    const withEv = items.filter((i) => i.evidence).map((i) => i.name);
    expect(withEv).toEqual(["Python", "TypeScript", "MCP", "FastAPI", "Next.js", "React"]);
    expect(skills.groups[0].items.map((i) => i.name)).toEqual(["Python", "TypeScript", "JavaScript", "C++", "SQL", "Bash"]);
    expect(skills.groups[6].items.map((i) => i.name)).toEqual(["Qdrant", "OpenSearch", "PostgreSQL", "MongoDB", "Elasticsearch", "Redis", "Firebase"]);
  });

  it("has the right roles and location", () => {
    const are = resume.roles.find((r) => r.id === "are")!;
    const swe = resume.roles.find((r) => r.id === "swe")!;
    expect(are.start).toBe("2025-04");
    expect(are.end).toBeNull();
    expect(swe.start).toBe("2024-02");
    expect(swe.end).toBe("2025-03");
    expect(are.bullets).toHaveLength(8);
    expect(swe.bullets).toHaveLength(9);
    expect(resume.location).toBe("Gurugram, India");
  });

  it("shows no repo matching a neverShow glob", () => {
    for (const r of repos)
      for (const g of policy.neverShow) expect(globToRegex(g).test(r.name), `${r.name} vs ${g}`).toBe(false);
  });

  it("only lumen-ai-notes and portfolio are live-demo", () => {
    expect(repos.filter((r) => r.live).map((r) => r.name).sort()).toEqual(["lumen-ai-notes", "portfolio"]);
  });

  it("has no banned brand name in any content file", () => {
    for (const f of ["resume", "skills", "repos", "policy"]) {
      const json = JSON.parse(readFileSync(`content/${f}.json`, "utf8"));
      // policy.bannedWords lists the words themselves; skip it
      const data = f === "policy" ? { ...json, bannedWords: [] } : json;
      for (const s of strings(data)) expect(isCopySafe(s, policy), `${f}: ${s}`).toBe(true);
    }
  });

  it("carries a source string in every content file", () => {
    for (const f of ["resume", "skills", "repos", "policy"]) {
      const json = JSON.parse(readFileSync(`content/${f}.json`, "utf8"));
      expect(typeof json.source).toBe("string");
    }
  });
});
