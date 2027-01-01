/* Listens to a Shaka Player that the app created. Nothing is imported from Shaka: we only describe the parts we read. */
import { cleanText, cleanUrl } from "./redact.ts";
import { round, type Adapter, type Recorder } from "./recorder.ts";
import { followVideo } from "./video.ts";

interface Track {
  height: number | null;
  bandwidth: number;
}

export interface ShakaPlayer {
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
  getMediaElement(): HTMLMediaElement | null;
  getStats(): Record<string, number>;
  isBuffering(): boolean;
  isLive(): boolean;
  getAssetUri?(): string | null;
  drmInfo?(): { keySystem: string } | null;
  getKeyStatuses?(): Record<string, string>;
}

interface Download {
  requestType: number;
  request: { uris: string[] };
  context?: { stream?: { type?: string } };
  response?: { data?: ArrayBuffer | ArrayBufferView; status?: number; timeMs?: number; fromCache?: boolean };
  error?: { code: number };
  httpResponseCode?: number;
  aborted?: boolean;
}

/** shaka.net.NetworkingEngine.RequestType. Other types (ads, app calls) are none of our business. */
const TYPES: Record<number, string> = { 0: "playlist", 1: "segment", 2: "licence", 5: "certificate", 6: "key" };
const STATS_EVERY = 10; // ticks, so every five seconds
const TIMED_OUT = 1003;
const CANCELLED = 7001;
const NO_TRIES_LEFT = 1010;
const CRITICAL = 2;
const MEDIA = 3;
const SEGMENT = 1;
const LONG_WAIT_MS = 2000;

export const isShaka = (player: object): player is ShakaPlayer =>
  typeof (player as ShakaPlayer).getMediaElement === "function" && typeof (player as ShakaPlayer).getStats === "function";

/** A short fingerprint, to tell whether a live playlist has changed. The start and end are enough, and quick to read. */
export function fingerprint(data: ArrayBuffer | ArrayBufferView): string {
  const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
  let hash = 2166136261 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    if (i === 4096 && bytes.length > 12288) i = bytes.length - 8192;
    hash = Math.imul(hash ^ bytes[i]!, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function followShaka(rec: Recorder, player: ShakaPlayer): Adapter {
  const video = followVideo(rec, () => player.getMediaElement(), "shaka", { waiting: () => player.isBuffering() });

  // Asking Shaka for its statistics is slow, so we ask only for what the <video> can't tell us, and only every five seconds.
  let ticks = 0;
  const stats = () => {
    if (player.getMediaElement()?.paused !== false) return;
    const { estimatedBandwidth, liveLatency } = player.getStats();
    rec.note("stats", { bw: Math.round(estimatedBandwidth || 0) || null, ...(liveLatency ? { live: round(liveLatency) } : {}) });
  };

  const about = (e: Download) => ({ type: e.context?.stream?.type ?? TYPES[e.requestType], url: cleanUrl(e.request.uris[0] ?? "") });
  // Pieces that the server has started to send. A viewer may report a freeze while the slow one is still on its way.
  const coming = new Map<string, { since: number; noted: number }>();
  const waiting = () => {
    if (!player.isBuffering()) return;
    const now = performance.now();
    for (const [uri, piece] of coming) {
      if (now - piece.since < LONG_WAIT_MS || now - piece.noted < LONG_WAIT_MS) continue;
      piece.noted = now;
      rec.note("waiting", { type: TYPES[SEGMENT], url: cleanUrl(uri), ms: Math.round(now - piece.since) });
    }
  };

  let quality = "";
  const changed = (e: { oldTrack?: Track | null; newTrack?: Track | null }) => {
    const to = e.newTrack;
    if (!to || quality === `${to.height}/${to.bandwidth}`) return;
    quality = `${to.height}/${to.bandwidth}`;
    rec.note("abr", { from: e.oldTrack?.height ?? null, res: to.height, br: to.bandwidth });
  };

  const on: Record<string, (event: never) => void> = {
    loading: () => {
      quality = "";
      coming.clear();
      rec.state("loading");
      rec.note("source", { url: cleanUrl(player.getAssetUri?.() ?? "") });
    },
    loaded: () => {
      const live = player.isLive();
      const length = player.getMediaElement()?.duration;
      // The length shows later whether the film ended too early.
      rec.note("loaded", { live, ks: player.drmInfo?.()?.keySystem || null, ...(!live && length! < 1e6 && { dur: Math.round(length!) }) });
    },
    buffering: (e: { buffering: boolean }) => {
      if (e.buffering) return rec.state("buffering");
      const el = player.getMediaElement();
      rec.state(!el || el.paused ? "paused" : "playing");
    },
    downloadheadersreceived: (e: Download) => {
      if (e.requestType === SEGMENT && e.request.uris[0]) coming.set(e.request.uris[0], { since: performance.now(), noted: 0 });
    },
    downloadcompleted: (e: Download) => {
      coming.delete(e.request.uris[0] ?? "");
      if (!TYPES[e.requestType]) return;
      const { data, status, timeMs, fromCache } = e.response ?? {};
      rec.note("net", {
        ...about(e),
        status: status ?? 200,
        bytes: data?.byteLength ?? 0,
        ms: Math.round(timeMs ?? 0),
        ...(fromCache ? { cached: true } : {}),
        ...(e.requestType === 0 && data ? { hash: fingerprint(data) } : {}),
      });
    },
    downloadfailed: (e: Download) => {
      coming.delete(e.request.uris[0] ?? "");
      // "Aborted" means that Shaka's own timer ran out: the server was too slow. That is a failure.
      const code = e.aborted ? TIMED_OUT : e.error?.code;
      // The player often cancels its own requests, for example after a jump. That isn't one.
      if (!TYPES[e.requestType] || !code || code === CANCELLED) return;
      // Shaka reports the end of its retries like one more failure. It is a decision, not a request.
      if (code === NO_TRIES_LEFT) return rec.note("gaveup", about(e));
      rec.note("net", { ...about(e), status: e.httpResponseCode || 0, err: code });
    },
    adaptation: changed,
    variantchanged: changed,
    keystatuschanged: () => rec.note("drm", { keys: [...new Set(Object.values(player.getKeyStatuses?.() ?? {}))] }),
    drmsessionupdate: () => rec.note("drm", { licence: "accepted" }),
    stalldetected: () => rec.note("stalled"),
    gapjumped: () => rec.note("gap"),
    error: (e: { detail?: { code: number; category: number; severity: number; data?: unknown[] } }) => {
      const error = e.detail;
      if (!error) return;
      rec.note("error", {
        code: error.code,
        from: "shaka",
        category: error.category,
        severity: error.severity,
        // Details are safe to keep for media errors only. For network errors they hold the server's whole answer.
        ...(error.category === MEDIA ? { msg: cleanText((error.data ?? []).filter((x) => typeof x !== "object").join(" ")) } : {}),
      });
      if (error.severity !== CRITICAL) return;
      rec.state("error");
      rec.fatal();
    },
  };
  for (const type in on) player.addEventListener(type, (on[type] = rec.safe(on[type] as (event: unknown) => void)));

  return {
    name: "shaka",
    version: (player.constructor as { version?: string }).version,
    tick() {
      video.tick();
      waiting();
      if (ticks++ % STATS_EVERY === 0) stats();
    },
    detach() {
      for (const type in on) player.removeEventListener(type, on[type]!);
      video.detach();
    },
  };
}
