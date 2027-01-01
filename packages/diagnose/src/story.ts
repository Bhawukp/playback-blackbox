/**
 * Turns a recording into a story: what the viewer saw, moment by moment, in plain words.
 * It states facts only. Finding the cause is the job of the rules.
 * The notes may come from anyone, so every field is checked before use, and no text from the file ends up in our sentences.
 */
import { errorName } from "./errors.ts";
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

/** Why a download failed. `late`: it took too long. `silent`: there was no answer at all. */
export type FailureKind = "missing" | "refused" | "server" | "turned-down" | "late" | "silent" | "unusable";

/** One thing that couldn't be downloaded, with all its tries. */
export interface Failure {
  type: string;
  kind: FailureKind;
  status: number | null;
  /** "Video piece 11" */
  name: string;
  times: number;
  from: number;
  last: number;
  /** When it was solved, or Infinity. */
  over: number;
  /** From the file, so not to be trusted. */
  urls: string[];
}

export interface Story {
  begin: number;
  end: number;
  /** When the film that had the trouble was opened. */
  opened: number;
  headline: string;
  /** The start of a sentence that can go on with "because". */
  effect: string;
  detail: string;
  /** The moment to look at first. */
  focus: number;
  /** False when the viewer saw no freeze, error or failed start. */
  trouble: boolean;
  spans: Span[];
  moments: Moment[];
  readings: Reading[];
  downloads: Download[];
  failures: Failure[];
}

const AFTER_JUMP_MS = 1500;
/** Readings arrive every half second. A longer silence than this means that nobody was writing. */
const SMALL_JUMP_S = 0.5;
const SILENCE_MS = 5000;
/** Slower than this isn't playing, whatever the player says. The slowest normal playback speed is 0.25. */
const STILL = 0.15;
/** After an error, the browser pauses the video by itself within this time. */
const SELF_PAUSE_MS = 1000;
const REAL_FREEZE_MS = 500;
const GONE_MS = 8000;
const LONG_WAIT_MS = 8000;
const LOOK_BACK_MS = 60_000;
const MOST_MOMENTS = 300;
/** Sound and picture rarely have exactly the same length. */
const EARLY_S = 5;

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
export function nameOf(note: Note): string {
  const [name, piece] = NAMES[typeOf(note)] ?? ["A file", false];
  if (!piece) return name;
  const number = pieceOf(note);
  return number !== null ? `${name} ${number}` : name === "Piece" ? "A piece" : `A ${name.toLowerCase()}`;
}

const WORDS: Record<FailureKind, string> = {
  missing: "wasn’t found",
  refused: "was refused",
  server: "failed on the server",
  "turned-down": "was turned down",
  late: "took too long",
  silent: "got no answer",
  unusable: "arrived, but couldn’t be used",
};

/** Null when the download worked. */
export function failureOf(note: Note): FailureKind | null {
  const status = num(note.status);
  if (status !== null && status >= 400) return status === 404 || status === 410 ? "missing" : status === 401 || status === 403 ? "refused" : status >= 500 ? "server" : "turned-down";
  if (note.err === 1003) return "late";
  if (note.err !== undefined && note.err !== null) return status ? "unusable" : "silent";
  return null;
}

function failure(note: Note): string | null {
  const kind = failureOf(note);
  if (!kind) return null;
  const status = num(note.status) ?? 0;
  return status >= 400 ? `${WORDS[kind]} (${Math.floor(status)})` : WORDS[kind];
}

/** Things of one kind that go wrong in a row. They become one line, not twenty. */
interface Run {
  moment: Moment;
  names: Set<string>;
  what: string;
  urls: Set<string>;
  /** The first piece that failed. */
  piece: number | null;
  note: Note;
  last: number;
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

  const said: Said[] = [];
  const moments: Moment[] = [];
  const readings: Reading[] = [];
  const downloads: Download[] = [];
  const films: number[] = [begin];
  const runs: Run[] = [];
  const open = new Map<string, Run>();

  // What the player says it is doing. Whether that is true is checked afterwards.
  let is = "loading" as Sight;
  let since = begin;
  let failedAt: number | null = null;
  let last = begin;
  let jumped = -Infinity;
  let played = false;

  const add = (t: number, text: string, tone: Moment["tone"] = "plain") => {
    const moment: Moment = { t, text, tone, times: 1 };
    moments.push(moment);
    return moment;
  };
  const show = (next: Sight, t: number) => {
    if (next === is) return;
    if (t > since) said.push({ from: since, to: t, is, failedAt });
    is = next;
    since = Math.max(since, t);
    failedAt = null;
  };
  const run = (key: string, name: string, what: string, note: Note) => {
    const known = open.get(key);
    if (known?.what === what) {
      known.moment.times++;
      known.last = note.t;
      known.names.add(name);
      known.urls.add(urlOf(note));
      return;
    }
    const fresh: Run = { moment: add(note.t, "", "bad"), names: new Set([name]), urls: new Set([urlOf(note)]), piece: pieceOf(note), what, note, last: note.t, over: Infinity };
    open.set(key, fresh);
    runs.push(fresh);
  };

  const onState = (s: unknown, t: number) => {
    if (s === "loading" || s === "ended") show(s, t);
    else if (s === "paused") {
      // The browser pauses by itself after an error. That isn't the viewer's choice.
      const byItself = is === "error" || (failedAt !== null && t - failedAt < SELF_PAUSE_MS);
      show(byItself ? "error" : "paused", t);
    } else if (s === "playing") {
      show("playing", t);
      played = true;
    } else if (s === "buffering") show(t - jumped < AFTER_JUMP_MS ? "jumping" : "frozen", t);
    else if (s === "error") {
      // The film may keep playing for a while from what is already saved.
      if (is === "playing") failedAt = t;
      else show("error", t);
    }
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
      played = typeof note.s === "string" && note.s !== "loading";
      onState(note.s, t);
    } else if (k === "state") onState(note.s, t);
    else if (k === "source") films.push(t);
    else if (k === "sample") readings.push({ t, pos: num(note.pos) ?? 0, buf: Math.max(0, num(note.buf) ?? 0), res: num(note.res) });
    else if (k === "seek") {
      // Players also nudge the film a little by themselves, to get past a hole. That isn't a jump.
      const from = readings.at(-1)?.pos;
      if (from !== undefined && Math.abs((num(note.to) ?? 0) - from) < SMALL_JUMP_S) {
        last = t;
        continue;
      }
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
        open.clear();
        films.push(t);
        add(t, "The page was reloaded");
      } else if (note.a === "offline") add(t, "The device went offline", "bad");
      else if (note.a === "online") add(t, "The device was back online", "good");
      else if (note.a === "hidden") add(t, "The viewer left the tab or app");
      else if (note.a === "visible") add(t, "The viewer came back");
    } else if (k === "gap") add(t, "The player skipped a hole in the video");
    else if (k === "report") add(t, "The viewer reported a problem");
    last = t;
  }
  said.push({ from: since, to: end, is, failedAt });

  function onError(note: Note): Moment {
    const who = note.from === "shaka" || note.from === "hls.js" ? "The player gave" : "The browser gave";
    const text = `${who} error ${errorName(note)}`;
    const same = moments.findLast((m) => m.text === text && note.t - m.t < LOOK_BACK_MS);
    if (same) same.times++;
    return same ?? add(note.t, text, "bad");
  }

  const spans = believe(said, readings);
  spans.forEach((span, i) => {
    const before = spans[i - 1];
    if (!before) return; // it was already so when the notes began, so it isn't news
    if (span.is === "frozen") add(span.from, "The picture froze", "bad");
    else if (span.is === "ended") add(span.from, "The video ended");
    else if (span.is === "playing") {
      if (before.is === "frozen" || before.is === "error") add(span.from, `The picture moved again after ${duration(before.to - before.from)}`, "good");
      else if (before.is === "loading") add(span.from, "The video started playing");
    }
  });
  moments.sort((a, b) => a.t - b.t);

  for (const { moment, names, what } of runs) {
    const [first = "", ...others] = names;
    const more = others.length ? ` and ${others.length} more` : "";
    moment.text =
      what === "gave up"
        ? `The player gave up on ${first[0]!.toLowerCase()}${first.slice(1)}${more}`
        : `${first}${more} ${others.length ? what.replace("wasn’t", "weren’t").replace("was ", "were ") : what}`;
  }

  const answer = summary(spans, runs, readings, moments, films, end, endedEarly(notes, spans, readings));
  const failures = runs
    .filter((x) => x.what !== "gave up")
    .map(
      (x): Failure => ({
        type: typeOf(x.note),
        kind: failureOf(x.note)!,
        status: num(x.note.status),
        name: [...x.names][0]!,
        times: x.moment.times,
        from: x.moment.t,
        last: x.last,
        over: x.over,
        urls: [...x.urls].slice(0, 5),
      }),
    );
  return { begin, end, ...answer, spans, moments: trim(moments), readings, downloads, failures };
}

/** A span as the player described it. `failedAt`: it gave an error in the middle, and claimed nothing since. */
type Said = Span & { failedAt: number | null };

/**
 * A player can say "playing" while the picture stands still: after an error, without a licence, or when a TV's decoder hangs.
 * The film's position can't lie, so it has the last word.
 */
function believe(said: Said[], readings: Reading[]): Span[] {
  const spans: Span[] = [];
  const push = (from: number, to: number, is: Sight) => {
    const before = spans.at(-1);
    if (before?.is === is && before.to === from) before.to = to;
    else if (to > from) spans.push({ from, to, is });
  };
  let i = 0;
  for (const span of said) {
    while (i < readings.length && readings[i]!.t < span.from) i++;
    if (span.is !== "playing") {
      push(span.from, span.to, span.is);
      continue;
    }
    const first = i;
    let at = span.from; // everything before this is settled
    let still: number | null = null;
    let to = span.from;
    const settle = () => {
      if (still === null) return;
      const failed = span.failedAt !== null && to > span.failedAt;
      const before = still > at ? "playing" : spans.at(-1)?.is;
      // Before the first real picture, a still picture is still loading.
      const is = before === undefined || before === "loading" || before === "none" ? "loading" : "frozen";
      let cut = to;
      if (failed) {
        cut = Math.min(to, Math.max(still, span.failedAt!));
        if (cut - still < SELF_PAUSE_MS && is === "frozen") still = cut; // it stopped because of the error
      }
      push(at, still, "playing");
      push(still, cut, is);
      push(cut, to, "error");
      at = to;
      still = null;
    };
    for (; i < readings.length && readings[i]!.t <= span.to; i++) {
      const now = readings[i]!;
      const then = readings[Math.max(first, i - 3)]!;
      const time = (now.t - then.t) / 1000;
      const moved = now.pos - then.pos;
      if (time >= 1 && time <= 3.5 && moved >= 0 && moved < STILL * time) {
        still ??= i - 3 <= first ? span.from : then.t;
        to = now.t;
      } else settle();
    }
    // Still standing at the last reading: nothing says that it moved after that.
    if (still !== null && span.to - to < 1000) to = span.to;
    settle();
    push(at, span.to, "playing");
    i = Math.max(first, i - 1);
  }
  return spans.length ? spans : [{ from: said[0]!.from, to: said[0]!.to, is: said[0]!.is }];
}

interface Early {
  t: number;
  /** Where the film stopped, and how long it is, in seconds. */
  at: number;
  of: number;
}

/** A player that finds nothing more to play can say that the film is over, although most of it is missing. */
function endedEarly(notes: readonly Note[], spans: Span[], readings: Reading[]): Early | null {
  const final = spans.at(-1)!;
  if (final.is !== "ended") return null;
  const of = num(notes.findLast((n) => n.k === "loaded" && n.t <= final.from)?.dur);
  const at = readings.findLast((r) => r.t <= final.to)?.pos;
  return of !== null && at !== undefined && at > 0 && of - at > Math.max(EARLY_S, of * 0.02) ? { t: final.from, at, of } : null;
}

/** A damaged or hostile file can hold thousands. Keep the start and the end. */
const trim = (moments: Moment[]) =>
  moments.length <= MOST_MOMENTS ? moments : [...moments.slice(0, MOST_MOMENTS / 2), ...moments.slice(-MOST_MOMENTS / 2)];

function summary(spans: Span[], runs: Run[], readings: Reading[], moments: Moment[], films: number[], end: number, early: Early | null): Pick<Story, "headline" | "effect" | "detail" | "focus" | "trouble" | "opened"> {
  const length = (s: Span) => s.to - s.from;
  const final = spans.at(-1)!;
  // Waiting a little after a jump is normal. Waiting for long isn't.
  const freezes = spans.filter((s) => (s.is === "frozen" && length(s) >= REAL_FREEZE_MS) || (s.is === "jumping" && length(s) >= LONG_WAIT_MS));
  /** The film that was open at a moment. A page can open several, one after the other. */
  const openedBy = (t: number) => films.findLast((film) => film <= t + 1000) ?? films[0]!;
  const playedBefore = (t: number) => spans.some((s) => s.is === "playing" && s.from <= t && s.to > openedBy(t) + 100);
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
  const say = (headline: string, effect: string, detail: string, focus: number, trouble = true) => ({ headline, effect, detail, focus, trouble, opened: openedBy(focus) });
  const everPlayed = playedBefore(final.from);

  // A short freeze at the very end, after several others, is just the next one.
  if (final.is === "frozen" && (freezes.length < 2 || length(final) >= GONE_MS)) {
    const again = freezes.length > 1 ? ` It had also frozen ${freezes.length === 2 ? "once" : `${freezes.length - 1} times`} before.` : "";
    return say("The video froze and didn’t come back", "The video froze", `${sign(final.from)} The picture had been still for ${duration(length(final))} when the notes end.${again}`, final.from);
  }
  if (early) {
    return say("The video ended too early", "The video ended too early", `It stopped at ${duration(early.at * 1000)}, but it is ${duration(early.of * 1000)} long. ${sign(early.t)}`, early.t);
  }
  if (final.is === "error") {
    return everPlayed
      ? say("The video stopped with an error", "The video stopped", sign(final.from), final.from)
      : say("The video never started", "The video never started", `The player stopped with an error. ${sign(final.from)}`, final.from);
  }
  if (final.is === "loading" && length(final) >= LONG_WAIT_MS) {
    return say(everPlayed ? "The video didn’t load again" : "The video never started", everPlayed ? "The video didn’t load again" : "The video never started", `It was still loading after ${duration(length(final))}. ${sign(end)}`, final.from);
  }
  if (final.is === "jumping" && length(final) >= LONG_WAIT_MS) {
    return say("The video got stuck after a jump", "The video got stuck after a jump", `The viewer jumped to another part, and it was still loading ${duration(length(final))} later. ${sign(end)}`, final.from);
  }
  if (freezes.length) {
    const worst = freezes.reduce((a, b) => (length(b) > length(a) ? b : a));
    const total = freezes.reduce((sum, s) => sum + length(s), 0);
    const next = spans[spans.indexOf(worst) + 1]?.is;
    if (freezes.length > 1) return say(`The video froze ${freezes.length} times`, "The video kept freezing", `That is ${duration(total)} in total. The longest took ${duration(length(worst))}. ${sign(worst.from)}`, worst.from);
    return say(`The video froze for ${duration(length(worst))}`, "The video froze", `${next === "playing" ? "Then it carried on by itself. " : next === "none" ? "Then the page was closed or reloaded. " : ""}${sign(worst.from)}`, worst.from);
  }
  const stop = spans.findLast((s) => s.is === "error");
  if (stop) return say("The video stopped with an error", "The video stopped", sign(stop.from), stop.from);
  if (!spans.some((s) => s.is === "playing") && !readings.some((r) => r.pos > 0)) return say("The video wasn’t playing yet", "", "The notes end before the first picture.", end, false);
  const first = failed[0];
  return say(
    "The video didn’t freeze",
    "",
    first ? `The viewer saw no freeze and no error, but something went wrong behind the scenes: ${lower(first.moment.text)}.` : "There is no freeze, no error and no failed download in these notes.",
    first?.moment.t ?? end,
    false,
  );
}

const lower = (text: string) => text[0]!.toLowerCase() + text.slice(1);

/** What the screen showed at one moment. */
export function lookAt(story: Story, t: number): Omit<Reading, "t"> & { is: Sight; since: number; picture: boolean } {
  const span = story.spans.find((s) => t < s.to) ?? story.spans.at(-1)!;
  // A film that never started has no picture to stand still on.
  const lastBig = story.spans.findLast((s) => s.from <= span.from && ["playing", "loading", "none"].includes(s.is));
  const picture = span.is !== "loading" && span.is !== "none" && (!lastBig || lastBig.is === "playing");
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
  return { is: span.is, since: span.from, picture, pos: smooth ? a.pos + ((b.pos - a.pos) * (t - a.t)) / (b.t - a.t) : pos, buf, res };
}
