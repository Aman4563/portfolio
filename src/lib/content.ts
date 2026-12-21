import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ZodType } from "zod";
import {
  PolicySchema,
  ReposFileSchema,
  ResumeSchema,
  SkillsSchema,
  type Policy,
  type RepoEntry,
  type Resume,
  type Skills,
} from "./schema";

// Build-time only: reads JSON from the repo root.
function load<T>(file: string, schema: ZodType<T>): T {
  const raw = readFileSync(resolve(process.cwd(), file), "utf8");
  const parsed = schema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error(`${file} is invalid: ${parsed.error.message}`);
  return parsed.data;
}

export const loadResume = (): Resume => load("content/resume.json", ResumeSchema);
export const loadSkills = (): Skills => load("content/skills.json", SkillsSchema);
export const loadRepos = (): RepoEntry[] => load("content/repos.json", ReposFileSchema).repos;
export const loadPolicy = (): Policy => load("content/policy.json", PolicySchema);
