import { z } from "zod";

export const SegmentSchema = z.object({ t: z.string(), em: z.boolean().optional() });
export type Segment = z.infer<typeof SegmentSchema>;

const Month = z.string().regex(/^\d{4}-\d{2}$/);

export const ResumeSchema = z.object({
  source: z.string().min(1),
  name: z.string(),
  title: z.string(),
  location: z.string(),
  timezone: z.string(),
  email: z.string(),
  github: z.url(),
  linkedin: z.url(),
  resumePdf: z.string(),
  openToRoles: z.boolean(),
  hero: z.object({ headline: z.array(SegmentSchema).min(1), pitch: z.string() }),
  metrics: z.array(
    z.object({
      id: z.string(),
      value: z.number(),
      prefix: z.string().optional(),
      suffix: z.string().optional(),
      label: z.string(),
    }),
  ),
  metricsNote: z.string(),
  company: z.object({ name: z.string(), legal: z.string(), start: Month }),
  roles: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      start: Month,
      end: Month.nullable(),
      bullets: z.array(z.object({ text: z.string(), metric: z.string().optional() })),
    }),
  ),
  projects: z.array(z.object({ name: z.string(), text: z.string() })),
  education: z.object({
    degree: z.string(),
    field: z.string(),
    school: z.string(),
    start: z.number(),
    end: z.number(),
    grade: z.string(),
  }),
  certifications: z.array(z.object({ name: z.string(), issuer: z.string(), date: Month })),
  brief: z.object({ summary: z.string(), coreSkills: z.array(z.string()) }),
});
export type Resume = z.infer<typeof ResumeSchema>;

const Step = z.object({ name: z.string(), line: z.string(), what: z.string(), why: z.string(), price: z.string().optional() });
/** `from` and `to` are step numbers: where the fault enters and where it is stopped. */
const Fault = z.object({ name: z.string(), from: z.number().int(), to: z.number().int(), start: z.string(), end: z.string() });

export const ProjectsSchema = z.object({
  source: z.string().min(1),
  projects: z.array(
    z.object({
      id: z.enum(["aud", "fin", "sms", "lum", "ans", "try", "rbi"]),
      title: z.string(),
      /** The card's colour class. */
      look: z.enum(["dk", "dk2", "lt", "wm"]),
      /** What it is, and how far: the line above the projects counts both, so a new word here has to be one it knows. */
      kind: z.enum(["tool", "study"]),
      status: z.enum(["Live", "Shipped, {tag}", "Finished", "In development"]),
      text: z.string(),
      facts: z.array(z.object({ value: z.string(), label: z.string() })),
      links: z.array(z.object({ text: z.string(), url: z.url() })).min(1),
      media: z.object({ video: z.string(), alt: z.string() }).optional(),
      steps: z.array(Step).min(2),
      faults: z.array(Fault),
    }),
  ),
});
export type Project = z.infer<typeof ProjectsSchema>["projects"][number];

export const SkillsSchema = z.object({
  source: z.string().min(1),
  /** Where a skill was used. Every id except "eth" is also a project id. */
  places: z.array(z.object({ id: z.string(), name: z.string() })),
  areas: z.array(
    z.object({
      name: z.string(),
      /** `used` maps a place to one sentence of proof. */
      skills: z.array(z.object({ name: z.string(), used: z.record(z.string(), z.string()).optional() })).min(1),
    }),
  ),
});
export type Skills = z.infer<typeof SkillsSchema>;

export const FixesSchema = z.object({
  source: z.string().min(1),
  fixes: z.array(
    z.object({
      name: z.string(),
      repo: z.string(),
      number: z.number().int(),
      id: z.number().int(),
      about: z.string(),
      before: z.string(),
      after: z.string(),
      also: z.object({ number: z.number().int(), id: z.number().int(), text: z.string() }).optional(),
    }),
  ),
});
export type Fix = z.infer<typeof FixesSchema>["fixes"][number];

export const PolicySchema = z.object({
  source: z.string().min(1),
  login: z.literal("Aman4563"),
  neverShow: z.array(z.string()),
  /** Any owner with one of these in its name. */
  excludeOwners: z.array(z.string().min(3)),
  bannedWords: z.array(z.string()),
});
export type Policy = z.infer<typeof PolicySchema>;
