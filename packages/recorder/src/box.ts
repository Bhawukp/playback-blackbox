import { describeDevice } from "./device.ts";
import { pack, saveFile } from "./file.ts";
import { Memory, type Line } from "./memory.ts";
import type { Adapter, Recorder, State } from "./recorder.ts";
import { followShaka, isShaka } from "./shaka.ts";
import { Sender } from "./send.ts";
import { countAutomatic, loadNotes, putReport, saveNotes } from "./store.ts";
import type { Blackbox, BlackboxOptions, ReportOptions } from "./types.ts";
import { FORMAT_VERSION } from "./version.ts";
import { followVideo } from "./video.ts";

declare const __VERSION__: string;

const TICK_MS = 500;
const SAVE_EVERY = 4; // ticks, so every two seconds
const LONG_FREEZE_MS = 8000;
const AFTER_MS = 10_000;
const REPORTS_PER_DAY = 5;
const ONE_VIEWER_MS = 172_800_000; // 48 hours
const ONE_VIEWER = "blackbox:until";
const nothing = () => {};

/** The database may lose a write while the page is closing. This small, instant storage doesn't. */
function stash(slot: string, lines: Line[]): void {
  try {
    sessionStorage.setItem(slot + ":last", JSON.stringify(lines));
  } catch {
    /* Blocked or full: the last two seconds may be lost. */
  }
}
function unstash(slot: string): Line[] {
  try {
    return JSON.parse(sessionStorage.getItem(slot + ":last") ?? "[]");
  } catch {
    return [];
  }
}

let boxes = 0;

const newId = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * One recording belongs to one box in one tab, and carries on after a reload.
 * The tab remembers it, because each tab has its own `sessionStorage`.
 */
function findRecording(slot: string): { id: string; startedAt: number; old: boolean } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(slot) ?? "null");
    if (saved?.id && saved.startedAt <= Date.now()) return { ...saved, old: true };
  } catch {
    /* Storage is blocked or damaged: start fresh. */
  }
  const fresh = { id: newId(), startedAt: Date.now() };
  try {
    sessionStorage.setItem(slot, JSON.stringify(fresh));
  } catch {
    /* Recording works without it. Only the notes from before a reload are lost. */
  }
  return { ...fresh, old: false };
}

/** One-viewer mode: until when does this device send reports by itself? */
function untilWhen(): number {
  try {
    const until = Number(localStorage.getItem(ONE_VIEWER));
    return until - Date.now() <= ONE_VIEWER_MS ? until : 0; // the clock of this device was changed
  } catch {
    return 0;
  }
}

export function createBlackbox(options: BlackboxOptions = {}): Blackbox {
  const { server, key, mode = "on-demand" } = options;
  const sender = server && mode !== "off" && typeof window !== "undefined" ? new Sender(server, key) : undefined;
  const slot = `blackbox:${boxes++}`;
  const memory = new Memory();
  let warned = false;
  let started = false;
  let recording = { id: "", startedAt: 0, old: false };
  let restored: Promise<void> = Promise.resolve();
  let clock = 0; // performance.now() at the moment the recording started
  let unsaved: Line[] = [];
  let adapter: Adapter | undefined;
  let player: { name: string; version?: string } | undefined;
  let detach = nothing;
  // What we know about playback, for noticing a freeze
  let state: State | undefined;
  let since = 0;
  let played = false;
  let jumped = -Infinity;
  let lastSample = "";
  let finishAuto: ((closing?: boolean) => void) | undefined;
  let oneViewer = sender ? untilWhen() : 0;

  /** We say it once, and never break the page. */
  const problem = (error: unknown) => {
    if (!warned) console.warn("[Black Box] Something went wrong. Your player isn't affected.", error);
    warned = true;
  };
  const safe: Recorder["safe"] = (fn) => (...args) => {
    try {
      fn(...args);
    } catch (error) {
      problem(error);
    }
  };

  const now = () => Math.max(0, Math.round(performance.now() - clock));
  const save = () => {
    if (!unsaved.length) return;
    const lines = unsaved;
    unsaved = [];
    saveNotes(recording.id, lines).catch(nothing); // no storage: memory only
  };

  const rec: Recorder = {
    safe,
    note(kind, data) {
      const line = memory.add({ t: now(), k: kind, ...data });
      unsaved.push(line);
      if (kind === "seek") jumped = line.t;
      if (kind === "error") save(); // a crash may follow
    },
    state(next) {
      // Before the first picture, waiting is loading. After it, waiting is a freeze.
      if (next === "buffering" && !played) next = "loading";
      if (next === state) return;
      if (next === "playing") played = true;
      if (next === "loading") played = false;
      state = next;
      since = now();
      rec.note("state", { s: next });
    },
    sample(data) {
      // A paused player that hasn't changed says nothing new. A frozen one does: that it is still frozen.
      const text = data.paused ? JSON.stringify(data) : "";
      if (text && text === lastSample) return;
      lastSample = text;
      rec.note("sample", data);
    },
    fatal: () => saveAutomatically("error"),
  };

  const write = (id: string, trigger: Record<string, unknown>) =>
    [
      JSON.stringify({
        v: FORMAT_VERSION,
        id,
        startedAt: new Date(recording.startedAt).toISOString(),
        sdk: __VERSION__,
        player: player ?? null,
        device: describeDevice(),
        trigger,
      }),
      ...memory.read(),
    ].join("\n");

  /** Automatic mode: save at once, in case the page closes, and again after ten seconds to show whether it recovered. */
  function saveAutomatically(type: string) {
    if ((mode !== "automatic" && oneViewer < Date.now()) || finishAuto) return;
    const id = newId();
    const trigger = { type, t: now() };
    const put = (finished: boolean, closing = false) => {
      const text = write(id, trigger);
      if (closing) sender?.lastChance(id, text);
      (sender ? sender.keep(id, text, true, finished) : putReport(id, { at: Date.now(), text, auto: true })).catch(nothing);
    };
    const timer = setTimeout(() => finishAuto?.(), AFTER_MS);
    finishAuto = safe((closing?: boolean) => {
      clearTimeout(timer);
      finishAuto = undefined;
      put(true, closing);
    });
    countAutomatic().then((count) => {
      if (count >= REPORTS_PER_DAY) {
        clearTimeout(timer);
        finishAuto = nothing; // this device has sent enough for today
      } else if (finishAuto) put(false);
    }, nothing);
  }

  function start() {
    if (started) return;
    started = true;
    recording = findRecording(slot);
    clock = performance.now() - (Date.now() - recording.startedAt);
    void sender?.flush(); // what an earlier visit couldn't send
    if (!recording.old) return;
    rec.note("page", { a: "reload" });
    const last = unstash(slot);
    restored = loadNotes(recording.id)
      .catch((): Line[] => [])
      .then((lines) => {
        const known = new Set(lines.map((line) => line.text));
        memory.restore([...lines, ...last.filter((line) => !known.has(line.text))]);
      });
  }

  function choose(target: object): Adapter | undefined {
    if (isShaka(target)) return followShaka(rec, target);
    if ("currentTime" in target && "buffered" in target) return followVideo(rec, () => target as HTMLMediaElement, "video");
    // hls.js has its own adapter in Phase 6. Until then, the <video> underneath gives the basics.
    if ("attachMedia" in target && "media" in target) return followVideo(rec, () => (target as { media: HTMLMediaElement | null }).media, "hls.js");
    return undefined;
  }

  // A link that ends in "?blackbox=CODE" makes this one device send reports by itself. We look now, because an app may
  // change the address before its player exists.
  const code = sender && new URLSearchParams(location.search).get("blackbox");
  if (sender && code) {
    sender.check(code).then((left) => {
      if (left <= 0) return console.warn("[Black Box] This one-viewer code has expired or doesn't exist.");
      oneViewer = Date.now() + Math.min(left, ONE_VIEWER_MS);
      localStorage.setItem(ONE_VIEWER, String(oneViewer)); // blocked storage: it works until the page closes
    }).catch(nothing);
  }

  return {
    attach(target) {
      // On a server (React, Next.js) there is no player to watch.
      if (mode === "off" || typeof window === "undefined") return nothing;
      detach();
      try {
        start();
        state = undefined;
        played = false;
        lastSample = "";
        adapter = choose(target);
        if (!adapter) {
          console.warn("[Black Box] This isn't a player we know. Pass a Shaka player, an Hls object or a <video>.");
          return nothing;
        }
        player = { name: adapter.name, version: adapter.version };
        const mine = adapter;
        let ticks = 0;
        const timer = setInterval(
          safe(() => {
            mine.tick();
            if (state === "buffering" && now() - since > LONG_FREEZE_MS && since - jumped > 1500) saveAutomatically("freeze");
            if (++ticks % SAVE_EVERY === 0) save();
          }),
          TICK_MS,
        );
        const page = safe((event: Event) => {
          if (event.type !== "visibilitychange") {
            rec.note("page", { a: event.type });
            if (event.type === "online") sender?.retry();
          } else {
            rec.note("page", { a: document.visibilityState });
            if (document.visibilityState === "hidden") save();
          }
        });
        const leave = safe((event?: Event) => {
          if (event) stash(slot, unsaved);
          save();
          finishAuto?.(Boolean(event));
        });
        document.addEventListener("visibilitychange", page);
        addEventListener("online", page);
        addEventListener("offline", page);
        addEventListener("pagehide", leave);

        const stop = safe(() => {
          if (detach !== stop) return;
          detach = nothing;
          clearInterval(timer);
          document.removeEventListener("visibilitychange", page);
          removeEventListener("online", page);
          removeEventListener("offline", page);
          removeEventListener("pagehide", leave);
          leave();
          mine.detach();
          adapter = undefined;
        });
        detach = stop;
        return stop;
      } catch (error) {
        problem(error);
        return nothing;
      }
    },

    async report({ note }: ReportOptions = {}) {
      if (mode === "off" || typeof window === "undefined") return;
      try {
        start();
        await restored;
        const trigger = { type: "report", t: now(), ...(note ? { note: String(note).slice(0, 1000) } : {}) };
        rec.note("report");
        const id = newId();
        const text = write(id, trigger);
        if (sender) await sender.keep(id, text, false);
        else saveFile(await pack(text), new Date());
      } catch (error) {
        problem(error);
      }
    },
  };
}
