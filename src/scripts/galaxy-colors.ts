// Source order and labels for the hero field, its list view and the share card. The colours themselves are the
// design tokens (--blue, --pass, --fail), read per theme by src/visual/field.ts and set in src/styles/galaxy.css.
import type { GalaxySource } from "../lib/schema.ts";

/** Source order for the list view, the caption and the field's colour slots (kept here so no client code imports zod). */
export const SOURCES: GalaxySource[] = ["lumen", "finresearch", "project"];

export const SOURCE_LABEL: Record<GalaxySource, string> = {
  lumen: "Lumen lectures",
  finresearch: "finresearch",
  project: "Projects",
};
