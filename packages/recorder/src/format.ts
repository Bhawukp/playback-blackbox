/**
 * Reads and checks a report file: `import { readReport } from "playback-blackbox/format"`.
 * It is separate from the recorder, so viewers never download it.
 * A report can come from anyone, so nothing in it is trusted. Show its contents as plain text only.
 */
import type { Note } from "./memory.ts";
import { FORMAT_VERSION } from "./version.ts";

export type { Note } from "./memory.ts";

export interface Header {
  v: number;
  id: string;
  startedAt: string;
  sdk: string;
  player: { name: string; version?: string } | null;
  device: Record<string, unknown>;
  trigger: { type: string; t: number; note?: string };
}

export interface Report {
  header: Header;
  notes: Note[];
  /** Lines that were skipped, in plain words. A good file has none. */
  problems: string[];
}

const LIMIT = 10_000_000;
/** Five minutes is about 2,000 notes. */
const MOST_NOTES = 50_000;
/** Three years, in milliseconds. Later than that isn't a recording. */
const LATEST = 1e11;
const TOO_BIG = "This file is too big to be a Black Box report.";
const NOT_OURS = "This isn't a Black Box report.";

/** Fields that the report page relies on. Kinds that aren't listed are allowed, so that new versions can add some. */
const NEEDS: Record<string, Record<string, "string" | "number">> = {
  state: { s: "string" },
  sample: { pos: "number", buf: "number" },
  net: { type: "string", url: "string" },
  gaveup: { type: "string", url: "string" },
  error: { code: "number" },
  seek: { to: "number" },
  page: { a: "string" },
};

/** JSON can hold `1e999`, which becomes Infinity. */
const is = (value: unknown, type: "string" | "number") => typeof value === type && (type === "string" || Number.isFinite(value));
const isTime = (t: unknown): t is number => typeof t === "number" && t >= 0 && t <= LATEST;
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const parse = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

export function parseReport(text: string): Report {
  const [first = "", ...rest] = text.split("\n");
  const header = parse(first);
  if (!isObject(header) || typeof header.v !== "number") throw new Error(NOT_OURS);
  if (header.v > FORMAT_VERSION) throw new Error("This report was made by a newer version of Black Box.");
  const { id, startedAt, sdk, player, device, trigger } = header;
  const good =
    typeof id === "string" &&
    typeof sdk === "string" &&
    typeof startedAt === "string" &&
    !Number.isNaN(Date.parse(startedAt)) &&
    (player === null || (isObject(player) && typeof player.name === "string")) &&
    isObject(device) &&
    isObject(trigger) &&
    typeof trigger.type === "string" &&
    isTime(trigger.t);
  if (!good) throw new Error("The first line of this report is damaged.");

  const notes: Note[] = [];
  const problems: string[] = [];
  for (const [i, line] of rest.entries()) {
    if (!line) continue;
    if (notes.length + problems.length >= MOST_NOTES) {
      problems.push(`This report has more than ${MOST_NOTES} lines. The rest was skipped.`);
      break;
    }
    const note = parse(line);
    const where = `Line ${i + 2}`;
    if (!isObject(note) || !isTime(note.t) || typeof note.k !== "string") {
      problems.push(`${where} isn't a note.`);
      continue;
    }
    const needs = Object.hasOwn(NEEDS, note.k) ? NEEDS[note.k]! : {};
    const missing = Object.keys(needs).find((field) => !is(note[field], needs[field]!));
    if (missing) problems.push(`${where} (${note.k}) has no valid "${missing}".`);
    else notes.push(note as Note);
  }
  notes.sort((a, b) => a.t - b.t);
  return { header: header as unknown as Header, notes, problems };
}

/** Opens a report file. Stops early if a small file unpacks into a huge one. */
export async function readReport(file: Blob): Promise<Report> {
  if (file.size > LIMIT) throw new Error(TOO_BIG);
  const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const packed = start[0] === 0x1f && start[1] === 0x8b;
  const stream = packed ? file.stream().pipeThrough(new DecompressionStream("gzip")) : file.stream();
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new Error(NOT_OURS);
    });
    if (done) break;
    size += value.length;
    if (size > LIMIT) {
      void reader.cancel();
      throw new Error(TOO_BIG);
    }
    text += decoder.decode(value, { stream: true });
  }
  return parseReport(text + decoder.decode());
}
