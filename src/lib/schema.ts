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

export const SkillsSchema = z.object({
  source: z.string().min(1),
  groups: z.array(
    z.object({
      name: z.string(),
      items: z
        .array(
          z.object({
            name: z.string(),
            evidence: z
              .array(z.object({ repo: z.string(), path: z.string(), needle: z.string() }))
              .optional(),
          }),
        )
        .min(1),
    }),
  ),
});
export type Skills = z.infer<typeof SkillsSchema>;

export const RepoEntrySchema = z.object({
  name: z.string(),
  title: z.string(),
  summary: z.string(),
  status: z.enum(["live", "shipped", "in-progress"]),
  topic: z.string(),
  stack: z.array(z.string()),
  live: z.object({ url: z.url() }).optional(),
});
export type RepoEntry = z.infer<typeof RepoEntrySchema>;

export const ReposFileSchema = z.object({ source: z.string().min(1), repos: z.array(RepoEntrySchema) });

export const PolicySchema = z.object({
  source: z.string().min(1),
  login: z.literal("Aman4563"),
  neverShow: z.array(z.string()),
  excludeOwners: z.array(z.string()),
  bannedWords: z.array(z.string()),
});
export type Policy = z.infer<typeof PolicySchema>;
