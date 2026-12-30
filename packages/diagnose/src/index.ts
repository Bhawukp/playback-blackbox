import { explainErrors, type ErrorHelp } from "./errors.ts";
import { gather } from "./facts.ts";
import { connection, licence, server, slow, stale, type Finding, type Rule } from "./rules.ts";
import { tellStory, type Story } from "./story.ts";

/** One note from a recording. `t` is milliseconds since the recording started, `k` is the kind of note. */
export interface Note {
  t: number;
  k: string;
  [field: string]: unknown;
}

export interface Diagnosis {
  /** Null means "we don't know", which is a proper answer. */
  cause: Finding | null;
  /** Other causes that also fit. */
  others: Finding[];
  /** What it was not, and how we know. */
  ruledOut: string[];
  /** What these notes can't tell. */
  unsure: string[];
  /** The error codes in the report, explained. */
  errors: ErrorHelp[];
}

/** The order matters only when two rules match: the first one is the cause, the others are shown below it. */
export const rules: Rule[] = [connection, licence, server, stale, slow];

/** Finds the cause of the trouble in a story. Without trouble there is nothing to explain, so no rule is asked. */
export function diagnose(notes: readonly Note[], story: Story = tellStory(notes), using: readonly Rule[] = rules): Diagnosis {
  const result: Diagnosis = { cause: null, others: [], ruledOut: [], unsure: [], errors: [] };
  if (!story.trouble) return result;
  const facts = gather(notes, story);
  result.errors = explainErrors(facts.notes);
  const found: Finding[] = [];
  for (const rule of using) {
    const answer = rule(facts);
    if ("found" in answer) found.push(answer.found);
    else if ("no" in answer) result.ruledOut.push(answer.no);
    else result.unsure.push(answer.unsure);
  }
  result.cause = found[0] ?? null;
  result.others = found.slice(1);
  return result;
}

export { duration, lookAt, tellStory } from "./story.ts";
export type { Download, Failure, Moment, Reading, Sight, Span, Story } from "./story.ts";
export type { ErrorHelp } from "./errors.ts";
export type { Answer, Check, Finding, Rule } from "./rules.ts";
