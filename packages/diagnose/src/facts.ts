/* Everything a rule may look at. It is prepared once, so that the rules can be short and read like sentences. */
import type { Note } from "./index.ts";
import { failureOf, type Failure, type Reading, type Story } from "./story.ts";

export interface Facts {
  story: Story;
  /** The notes about the film that had the trouble, until the trouble was over. */
  notes: Note[];
  /** When the trouble started and ended. */
  from: number;
  to: number;
  /** Failures that weren't solved when the trouble started, and that could have caused it. */
  failures: Failure[];
  /** Downloads that worked. */
  arrived: Note[];
  /** From a player that shows its downloads. A plain <video> hides them. */
  seesDownloads: boolean;
  /** Null when the notes don't say. */
  live: boolean | null;
  /** The copy protection, null for none, undefined when the notes don't say. */
  protection: string | null | undefined;
  /** Bits a second that the chosen quality needs. */
  needs: number | null;
  /** Bits a second that arrived around the trouble. */
  speed: number | null;
  /** The piece that was still on its way at the end, after the server had started to send it. */
  waiting: Note | null;
  /** The browser said that it couldn't read or show what it got. */
  rejected: Note | null;
  /** Pieces that arrived completely, and still added nothing that could be played. */
  useless: Note[];
  /** Requests by a plain <video> that brought nothing, while no new video arrived either. The browser keeps trying. */
  inVain: Note[];
  /** Seconds of new video that arrived for each second that passed, around the trouble. */
  supply: { arrived: number; seconds: number; /** Nothing at all came after the trouble started. */ stopped: boolean } | null;
  /** The seconds saved ahead when the trouble started. */
  saved: number | null;
  /** True when the viewer had already seen a picture. */
  showing: boolean;
  /** True when there was almost nothing left to show, or nothing to show yet. */
  ranOut: boolean;
}

/** Shaka's errors for a piece that the browser refused (3014, 3015), a video that it couldn't show (3016), and a piece that can't be converted (3018). */
const REJECTED = [3014, 3015, 3016, 3018];
const LOOK_BACK_MS = 60_000;
const AROUND_MS = 12_000;
const NEARLY_EMPTY_S = 2.5;
/** Chrome stops a plain <video> earlier, with up to four seconds left, when it expects that the rest will come too late. */
const NEARLY_EMPTY_PLAIN_S = 4.5;
const REFILLED_S = 1;
const SETTLE_MS = 1500;
const GREW_S = 0.3;
/** On a very slow connection, it takes this long to see whether anything still arrives. */
const STOPPED_MS = 4000;

export const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const number = (x: unknown) => (isNumber(x) ? x : null);

export function gather(all: readonly Note[], story: Story): Facts {
  const from = story.focus;
  const to = story.spans.find((s) => from >= s.from && from < s.to)?.to ?? story.end;
  const notes = all.filter((n) => n.t >= story.opened && n.t <= to);
  const readings = story.readings.filter((r) => r.t >= story.opened && r.t <= to);
  const loaded = notes.findLast((n) => n.k === "loaded");
  const arrived = notes.filter((n) => n.k === "net" && !failureOf(n));
  const before = readings.findLast((r) => r.t <= from + 600);
  const saved = before ? before.buf : null;
  const seesDownloads = notes.some((n) => n.k === "loaded" || (n.k === "net" && n.type !== "file"));
  const showing = story.spans.some((s) => s.is === "playing" && s.to > story.opened + 100 && s.from < from);

  return {
    story,
    notes,
    from,
    to,
    failures: story.failures.filter((f) => f.from >= story.opened && f.from <= to && f.from > from - LOOK_BACK_MS && f.over > from && !refilled(readings, f.from + SETTLE_MS, from)),
    arrived,
    seesDownloads,
    live: typeof loaded?.live === "boolean" ? loaded.live : null,
    protection: loaded ? (typeof loaded.ks === "string" ? loaded.ks : null) : undefined,
    needs: number(notes.findLast((n) => n.k === "abr" && isNumber(n.br) && n.br > 0)?.br),
    speed: speedOf(notes, arrived, from),
    waiting: waitingOf(notes, from),
    rejected: notes.find((n) => n.k === "error" && n.t > from - LOOK_BACK_MS && (n.from === "shaka" ? REJECTED : [3]).includes(n.code as number)) ?? null,
    useless: uselessOf(notes, arrived, readings, from),
    inVain: seesDownloads ? [] : inVainOf(notes, readings, from),
    supply: supplyOf(notes, readings, from),
    saved,
    showing,
    ranOut: !showing || (saved !== null && saved <= (seesDownloads ? NEARLY_EMPTY_S : NEARLY_EMPTY_PLAIN_S)),
  };
}

/** If new video kept arriving after a failure, that failure didn't stop the video. */
function refilled(readings: Reading[], after: number, until: number): boolean {
  let first: number | null = null;
  for (const { t, pos, buf } of readings) {
    if (t < after || t > until) continue;
    first ??= pos + buf;
    if (pos + buf > first + REFILLED_S) return true;
  }
  return false;
}

/** The last few pieces tell more than an average, because fast ones from before would hide the problem. */
function speedOf(notes: Note[], arrived: Note[], from: number): number | null {
  const speeds = arrived
    .filter((n) => n.t > from - AROUND_MS && !n.cached && n.type !== "playlist" && isNumber(n.bytes) && n.bytes > 10_000 && isNumber(n.ms) && n.ms > 0)
    .slice(-3)
    .map((n) => ((n.bytes as number) * 8000) / (n.ms as number))
    .sort((a, b) => a - b);
  if (speeds.length) return speeds[speeds.length >> 1]!;
  return number(notes.findLast((n) => n.k === "stats" && isNumber(n.bw))?.bw);
}

function waitingOf(notes: Note[], from: number): Note | null {
  const last = notes.findLast((n) => n.k === "waiting" && n.t >= from && isNumber(n.ms));
  return last && !notes.some((n) => n.k === "net" && n.t >= last.t && n.url === last.url) ? last : null;
}

function supplyOf(notes: Note[], readings: Reading[], from: number): Facts["supply"] {
  // A jump throws saved video away, so count only from after it.
  const jump = notes.findLast((n) => n.k === "seek" && n.t <= from)?.t ?? 0;
  const near = readings.filter((r) => r.t > Math.max(from - AROUND_MS, jump + 500) && r.t < from + AROUND_MS);
  const b = near.at(-1);
  if (!b) return null;
  // Count from when the saved video began to shrink. Seconds that arrived quickly before that would hide the problem.
  const starts = near.filter((r) => r.t <= from && b.t - r.t >= 3000);
  if (!starts.length) return null;
  const a = starts.reduce((top, r) => (top.buf > r.buf ? top : r));
  return { arrived: Math.max(0, b.pos + b.buf - a.pos - a.buf), seconds: (b.t - a.t) / 1000, stopped: b.t - from > STOPPED_MS && !grewAfter(readings, from) };
}

/** Did any new video arrive after this moment? */
function grewAfter(readings: Reading[], t: number): boolean {
  const after = readings.filter((r) => r.t >= t);
  const [a, b] = [after[0], after.at(-1)];
  return Boolean(a && b && b.pos + b.buf - a.pos - a.buf > GREW_S);
}

/** Players don't always notice that a piece is damaged. But then pieces keep arriving, and the saved video stops growing. */
function uselessOf(notes: Note[], arrived: Note[], readings: Reading[], from: number): Note[] {
  const jump = notes.findLast((n) => n.k === "seek" && n.t <= from)?.t ?? 0;
  const since = readings.filter((r) => r.t > jump + 500);
  const end = Math.max(...since.map((r) => r.pos + r.buf));
  const full = since.find((r) => r.pos + r.buf > end - GREW_S)?.t; // nothing was added after this
  if (full === undefined) return [];
  // A piece needs a moment to be added, and setup files never add anything.
  const pieces = arrived.filter((n) => n.t > full + REFILLED_S * 1000 && (n.type === "video" || n.type === "segment") && !/init[^/]*$/i.test(String(n.url)));
  return pieces.length >= 3 ? pieces : [];
}

/** One empty answer proves nothing, because browsers hide the details of other websites. Several in a row, with no new video, do. */
function inVainOf(notes: Note[], readings: Reading[], from: number): Note[] {
  const empty = notes.filter((n) => n.k === "net" && n.type === "file" && n.t > from - SETTLE_MS * 2 && !isNumber(n.status) && !n.bytes);
  return empty.length >= 3 && !grewAfter(readings, empty[0]!.t) ? empty : [];
}
