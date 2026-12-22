// Build-time only: reads and checks the JSON files the page is made from.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ZodType } from "zod";
import {
  FixesSchema,
  PolicySchema,
  ProjectsSchema,
  ResumeSchema,
  SkillsSchema,
  type Fix,
  type Policy,
  type Project,
  type Resume,
  type Skills,
} from "./schema.ts";
import { parseSnapshot, type Snapshot } from "./snapshot.ts";

function load<T>(file: string, schema: ZodType<T>): T {
  const parsed = schema.safeParse(JSON.parse(readFileSync(resolve(process.cwd(), file), "utf8")));
  if (!parsed.success) throw new Error(`${file} is invalid: ${parsed.error.message}`);
  return parsed.data;
}

export const loadResume = (): Resume => load("content/resume.json", ResumeSchema);
export const loadProjects = (): Project[] => load("content/projects.json", ProjectsSchema).projects;
export const loadSkills = (): Skills => load("content/skills.json", SkillsSchema);
export const loadFixes = (): Fix[] => load("content/fixes.json", FixesSchema).fixes;
export const loadPolicy = (): Policy => load("content/policy.json", PolicySchema);

export function loadGithub(): Snapshot {
  const file = resolve(process.cwd(), "data/github.json");
  if (!existsSync(file)) throw new Error("data/github.json missing: run npm run data");
  const s = parseSnapshot(JSON.parse(readFileSync(file, "utf8")));
  if (!s) throw new Error("data/github.json is invalid: run npm run data");
  return s;
}
