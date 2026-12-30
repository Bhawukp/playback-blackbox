/**
 * Turns a recording into a story: what the viewer saw, moment by moment, in plain words.
 * It states facts only. Finding the cause is the job of the rules.
 * The notes may come from anyone, so every field is checked before use, and no text from the file ends up in our sentences.
 */
import type { Note } from "./index.ts";

/** What was on the viewer's screen. `none` means that nothing was recorded, for example while the page was closed. */
export type Sight = "loading" | "playing" | "paused" | "frozen" | "jumping" | "ended" | "error" | "none";

export interface Span {
  from: number;
  to: number;
  is: Sight;
}

export interface Moment {
  t: number;
  text: string;
  tone: "bad" | "good" | "plain";
  /** How many times it happened in a row. */
  times: number;
  /** From before the part that was kept. */
  earlier?: true;
}

export interface Reading {
  t: number;
  pos: number;
  buf: number;
  res: number | null;
}

export interface Download {
  from: number;
  to: number;
  ok: boolean;
}

export interface Story {
  begin: number;
  end: number;
  headline: string;
  detail: string;
  /** The moment to look at first. */
  focus: number;
  /** False when the viewer saw no freeze, error or failed start. */
  trouble: boolean;
  spans: Span[];
  moments: Moment[];
  readings: Reading[];
  downloads: Download[];
}

const AFTER_JUMP_MS = 1500;
/** Readings arrive every half second. A longer silence than this means that nobody was writing. */
const SILENCE_MS = 5000;
const STILL_MS = 1000;
const REAL_FREEZE_MS = 500;
const LONG_WAIT_MS = 8000;
const LOOK_BACK_MS = 60_000;
const MOST_MOMENTS = 300;

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

export function duration(ms: number): string {
  const s = ms / 1000;
  if (s < 9.95) return s.toFixed(1) === "1.0" ? "1 second" : `${s.toFixed(1).replace(".0", "")} seconds`;
  if (s < 90) return `${Math.round(s)} seconds`;
  const minutes = Math.floor(Math.round(s) / 60);
  return `${minutes} min ${Math.round(s) % 60} s`;
}

const NAMES: Record<string, [one: string, piece: boolean]> = {
  playlist: ["The playlist", false],
  video: ["Video piece", true],
  audio: ["Sound piece", true],
  text: ["Subtitle piece", true],
  segment: ["Piece", true],
  licence: ["The copy protection licence", false],
  certificate: ["The copy protection certificate", false],
  key: ["The key that unlocks the video", false],
  file: ["The video file", false],
};
const typeOf = (note: Note) => (typeof note.type === "string" && Object.hasOwn(NAMES, note.type) ? note.type : "other");

const urlOf = (note: Note) => (typeof note.url === "string" ? note.url : "");

/** 11, from an address such as `/film/hi/00011.mp4`. */
function pieceOf(note: Note): number | null {
  const number = /(\d{1,7})\.\w{1,5}$/.exec(urlOf(note).slice(-60))?.[1];
  return number && NAMES[typeOf(note)]?.[1] ? Number(number) : null;
}

/** "Video piece 11" */
function nameOf(note: Note): string {
  const [name, piece] = NAMES[typeOf(note)] ?? ["A file", false];
  if (!piece) return name;
  const number = pieceOf(note);
  return number !== null ? `${name} ${number}` : name === "Piece" ? "A piece" : `A ${name.toLowerCase()}`;
}

function failure(note: Note): string | null {
  const status = num(note.status);
  if (status !== null && status >= 400) {
    const why = status === 404 || status === 410 ? "wasn’t found" : status === 401 || status === 403 ? "was refused" : status >= 500 ? "failed on the server" : "was turned down";
    return `${why} (${Math.floor(status)})`;
  }
  if (note.err === 1003) return "took too long";
  if (note.err !== undefined && note.err !== null) return status ? "arrived, but couldn’t be used" : "got no answer";
  return null;
}

/** Things of one kind that go wrong in a row. They become one line, not twenty. */
interface Run {
  moment: Moment;
  names: Set<string>;
  what: string;
  urls: Set<string>;
  /** The first piece that failed. */
  piece: number | null;
  /** When it was solved. */
  over: number;
}

/** A playlist or a small setup file that arrives says nothing about the piece that is missing. That piece must arrive, or a later one. */
function solves(note: Note, run: Run): boolean {
  if (run.urls.has(urlOf(note))) return true;
  if (typeOf(note) === "playlist") return false;
  const piece = pieceOf(note);
  return run.piece === null || (piece !== null && piece >= run.piece);
}

export function tellStory(notes: readonly Note[]): Story {
  const start = notes.find((n) => n.k === "start");
  const begin = start?.t ?? notes[0]?.t ?? 0;
  const end = Math.max(begin + 1, notes.at(-1)?.t ?? 0);

  const spans: Span[] = [];
  const moments: Moment[] = [];
  const readings: Reading[] = [];
  const downloads: Download[] = [];
  const runs: Run[] = [];
  const open = new Map<string, Run>();

  let is = "loading" as Sight;
  let since = begin;
  let last = begin;
  let jumped = -Infinity;
  let played = false;
  let broken = false; // the player gave an error, but saved video may still be playing
  let moved = begin;

  const add = (t: number, text: string, tone: Moment["tone"] = "plain") => {
    const moment: Moment = { t, text, tone, times: 1 };
    moments.push(moment);
    return moment;
  };
  const show = (next: Sight, t: number) => {
    if (next === is) return;
    if (t > since) spans.push({ from: since, to: t, is });
    is = next;
    since = Math.max(since, t);
  };
  const run = (key: string, name: string, what: string, note: Note) => {
    const known = open.get(key);
    if (known?.what === what) {
      known.moment.times++;
      known.names.add(name);
      known.urls.add(urlOf(note));
      return;
    }
    const fresh: Run = { moment: add(note.t, "", "bad"), names: new Set([name]), urls: new Set([urlOf(note)]), piece: pieceOf(note), what, over: Infinity };
    open.set(key, fresh);
    runs.push(fresh);
  };

  const onState = (s: unknown, t: number) => {
    if (s === "loading") show("loading", t);
    else if (s === "paused") show("paused", t);
    else if (s === "ended") {
      show("ended", t);
      add(t, "The video reached the end");
    } else if (s === "playing") {
      const was = is;
      const waited = t - since;
      show("playing", t);
      if (!played) add(t, "The video started playing");
      else if (was === "frozen" || was === "error") add(t, `The picture moved again after ${duration(waited)}`, "good");
      played = true;
    } else if (s === "buffering") {
      const jump = t - jumped < AFTER_JUMP_MS;
      show(jump ? "jumping" : "frozen", t);
      if (!jump) add(t, "The picture froze", "bad");
    } else if (s === "error") {
      // The film may keep playing for a while from what is already saved.
      if (is !== "playing") show("error", t);
      broken = true;
      moved = t;
      return;
    }
    broken = false;
  };

  for (const note of notes) {
    const { t, k } = note;
    if (t < begin) {
      if (k === "error") onError(note).earlier = true;
      continue;
    }
    if ((is === "playing" || is === "frozen") && t - last > SILENCE_MS) {
      const before = is;
      show("none", last);
      if (!(k === "page" && note.a === "reload")) show(before, t);
    }

    if (k === "start") {
      if (typeof note.s === "string") {
        played = note.s !== "loading";
        onState(note.s, t);
        moments.length = moments.filter((m) => m.earlier).length; // it began earlier, so it isn't news
      }
    } else if (k === "state") onState(note.s, t);
    else if (k === "sample") {
      const before = readings.at(-1);
      const reading = { t, pos: num(note.pos) ?? 0, buf: Math.max(0, num(note.buf) ?? 0), res: num(note.res) };
      readings.push(reading);
      if (broken && before) {
        if (reading.pos !== before.pos) {
          moved = t;
          show("playing", t);
        } else if (is === "playing" && t - moved >= STILL_MS) show("error", moved);
      }
    } else if (k === "seek") {
      jumped = t;
      if (played) add(t, "The viewer jumped to another part");
    } else if (k === "net") {
      const type = typeOf(note);
      const what = failure(note);
      downloads.push({ from: Math.max(begin, t - Math.max(0, num(note.ms) ?? 0)), to: t, ok: !what });
      if (what) run(type, nameOf(note), what, note);
      else {
        const known = open.get(type);
        if (known && solves(note, known)) {
          known.over = t;
          open.delete(type);
          open.delete(`${type} gave up`);
          add(t, `${nameOf(note)} arrived, so downloads work again`, "good");
        }
      }
    } else if (k === "gaveup") run(`${typeOf(note)} gave up`, nameOf(note), "gave up", note);
    else if (k === "error") onError(note);
    else if (k === "abr") {
      const from = num(note.from);
      const res = num(note.res);
      if (played && from && res && from !== res) add(t, `The player chose a ${res < from ? "lower" : "higher"} quality (${from}p to ${res}p)`);
    } else if (k === "page") {
      if (note.a === "reload") {
        show("none", last);
        show("loading", t);
        played = false;
        broken = false;
        open.clear();
        add(t, "The page was reloaded");
      } else if (note.a === "offline") add(t, "The device went offline", "bad");
      else if (note.a === "online") add(t, "The device was back online", "good");
      else if (note.a === "hidden") add(t, "The viewer left the tab or app");
      else if (note.a === "visible") add(t, "The viewer came back");
    } else if (k === "gap") add(t, "The player skipped a hole in the video");
    else if (k === "report") add(t, "The viewer reported a problem");
    last = t;
  }
  // An error, and then not a single new picture.
  if (broken && is === "playing" && end - moved >= STILL_MS) show("error", moved);
  spans.push({ from: since, to: end, is });

  function onError(note: Note): Moment {
    const code = Math.floor(num(note.code) ?? 0);
    const who = note.from === "shaka" ? "The player gave" : "The browser gave";
    const text = `${who} error ${code}`;
    const same = moments.findLast((m) => m.text === text && note.t - m.t < LOOK_BACK_MS);
    if (same) same.times++;
    return same ?? add(note.t, text, "bad");
  }

  for (const { moment, names, what } of runs) {
    const [first = "", ...others] = names;
    const more = others.length ? ` and ${others.length} more` : "";
    moment.text =
      what === "gave up"
        ? `The player gave up on ${first[0]!.toLowerCase()}${first.slice(1)}${more}`
        : `${first}${more} ${others.length ? what.replace("wasn’t", "weren’t").replace("was ", "were ") : what}`;
  }

  return { begin, end, ...summary(spans, runs, readings, moments, end), spans, moments: trim(moments), readings, downloads };
}

/** A damaged or hostile file can hold thousands. Keep the start and the end. */
const trim = (moments: Moment[]) =>
  moments.length <= MOST_MOMENTS ? moments : [...moments.slice(0, MOST_MOMENTS / 2), ...moments.slice(-MOST_MOMENTS / 2)];

function summary(spans: Span[], runs: Run[], readings: Reading[], moments: Moment[], end: number): Pick<Story, "headline" | "detail" | "focus" | "trouble"> {
  const length = (s: Span) => s.to - s.from;
  const final = spans.at(-1)!;
  const freezes = spans.filter((s) => s.is === "frozen" && length(s) >= REAL_FREEZE_MS);
  const everPlayed = spans.some((s) => s.is === "playing");
  const failed = runs.filter((r) => r.what !== "gave up");

  /** The first thing that went wrong before `t`, and hadn't been solved by then. */
  const sign = (t: number): string => {
    const first = failed.find((r) => r.moment.t <= t && r.moment.t > t - LOOK_BACK_MS && r.over > t);
    if (first) {
      const ahead = t - first.moment.t;
      return ahead < 1000 ? `At that moment, this went wrong: ${lower(first.moment.text)}.` : `The first sign of trouble came ${duration(ahead)} earlier: ${lower(first.moment.text)}.`;
    }
    const error = moments.find((m) => / gave error /.test(m.text) && m.t <= t + 1000 && m.t > t - LOOK_BACK_MS);
    if (error) return `${error.text}. No download had failed.`;
    const reading = readings.findLast((r) => r.t <= t + 600);
    if (reading && reading.buf < 1) return "No download had failed, but the player had used up the video it had saved ahead.";
    return "No download had failed before that.";
  };
  const say = (headline: string, detail: string, focus: number, trouble = true) => ({ headline, detail, focus, trouble });

  if (final.is === "frozen") {
    const again = freezes.length > 1 ? ` It had also frozen ${freezes.length === 2 ? "once" : `${freezes.length - 1} times`} before.` : "";
    return say("The video froze and didn’t come back", `${sign(final.from)} The picture had been still for ${duration(length(final))} when the notes end.${again}`, final.from);
  }
  if (final.is === "error") {
    return everPlayed
      ? say("The video stopped with an error", sign(final.from), final.from)
      : say("The video never started", `The player stopped with an error. ${sign(final.from)}`, final.from);
  }
  if (final.is === "loading" && length(final) >= LONG_WAIT_MS) {
    return say(everPlayed ? "The video didn’t load again" : "The video never started", `It was still loading after ${duration(length(final))}. ${sign(end)}`, final.from);
  }
  if (final.is === "jumping" && length(final) >= LONG_WAIT_MS) {
    return say("The video got stuck after a jump", `The viewer jumped to another part, and it was still loading ${duration(length(final))} later. ${sign(end)}`, final.from);
  }
  if (freezes.length) {
    const worst = freezes.reduce((a, b) => (length(b) > length(a) ? b : a));
    const total = freezes.reduce((sum, s) => sum + length(s), 0);
    const next = spans[spans.indexOf(worst) + 1]?.is;
    if (freezes.length > 1) return say(`The video froze ${freezes.length} times`, `That is ${duration(total)} in total. The longest took ${duration(length(worst))}. ${sign(worst.from)}`, worst.from);
    return say(`The video froze for ${duration(length(worst))}`, `${next === "playing" ? "Then it carried on by itself. " : next === "none" ? "Then the page was closed or reloaded. " : ""}${sign(worst.from)}`, worst.from);
  }
  const stop = spans.findLast((s) => s.is === "error");
  if (stop) return say("The video stopped with an error", sign(stop.from), stop.from);
  if (!everPlayed && !readings.some((r) => r.pos > 0)) return say("The video wasn’t playing yet", "The notes end before the first picture.", end, false);
  const first = failed[0];
  return say(
    "The video didn’t freeze",
    first ? `The viewer saw no freeze and no error, but something went wrong behind the scenes: ${lower(first.moment.text)}.` : "There is no freeze, no error and no failed download in these notes.",
    first?.moment.t ?? end,
    false,
  );
}

const lower = (text: string) => text[0]!.toLowerCase() + text.slice(1);

/** What the screen showed at one moment. */
export function lookAt(story: Story, t: number): Omit<Reading, "t"> & { is: Sight; since: number } {
  const span = story.spans.find((s) => t < s.to) ?? story.spans.at(-1)!;
  // The last reading at or before this moment.
  let low = 0;
  let high = story.readings.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (story.readings[middle]!.t <= t) low = middle + 1;
    else high = middle;
  }
  const a = story.readings[low - 1];
  const b = story.readings[low];
  const { pos, buf, res } = a ?? b ?? { pos: 0, buf: 0, res: null };
  // Between two readings the film kept moving, unless the viewer jumped.
  const smooth = span.is === "playing" && a && b && b.pos > a.pos && b.pos - a.pos < 5;
  return { is: span.is, since: span.from, pos: smooth ? a.pos + ((b.pos - a.pos) * (t - a.t)) / (b.t - a.t) : pos, buf, res };
}
