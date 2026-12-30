/** One note from a recording. `t` is milliseconds since the recording started, `k` is the kind of note. */
export interface Note {
  t: number;
  k: string;
  [field: string]: unknown;
}

/** One thing we checked, and whether it was fine. Checks replace a made-up confidence number. */
export interface Check {
  ok: boolean;
  text: string;
}

export interface Finding {
  id: string;
  title: string;
  why: string;
  fix: string;
  checks: Check[];
}

export type Rule = (notes: readonly Note[]) => Finding | null;

/** The rules arrive in Phase 3. */
export const rules: Rule[] = [];

/** Runs every rule. An empty list means "we don't know", which is a valid answer. */
export function diagnose(notes: readonly Note[], using: readonly Rule[] = rules): Finding[] {
  return using.map((rule) => rule(notes)).filter((finding) => finding !== null);
}

export { duration, lookAt, tellStory } from "./story.ts";
export type { Download, Moment, Reading, Sight, Span, Story } from "./story.ts";
