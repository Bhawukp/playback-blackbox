/* Listens to an hls.js player that the app created. Nothing is imported from hls.js: we only describe the parts we read.
   It writes the same notes as the adapter for Shaka, so that one set of rules can read both. */
import { cleanText, cleanUrl } from "./redact.ts";
import { noteWaiting, round, TIMED_OUT, type Adapter, type Recorder } from "./recorder.ts";
import { fingerprint } from "./shaka.ts";
import { followVideo } from "./video.ts";

interface Stats {
  loaded: number;
  loading: { start: number; first: number; end: number };
}
interface Fragment {
  url: string;
  type: string;
  stats: Stats;
}
interface Details {
  url: string;
  m3u8: string;
  live: boolean;
  totalduration: number;
  encryptedFragments?: { decryptdata?: { keyFormat?: string } | null }[];
}
interface Loaded {
  frag?: Fragment;
  part?: Fragment | null;
  details?: Details;
  stats?: Stats;
}
interface Failed {
  type: string;
  details: string;
  fatal: boolean;
  error?: Error;
  frag?: Fragment;
  part?: Fragment | null;
  url?: string;
  context?: { url?: string };
  response?: { code?: number; url?: string };
}

export interface HlsPlayer {
  on(event: string, listener: (event: string, data: never) => void): void;
  off(event: string, listener: (event: string, data: never) => void): void;
  attachMedia(video: HTMLMediaElement): void;
  media: HTMLMediaElement | null;
  url?: string | null;
  levels?: { height?: number; bitrate?: number }[];
  latestLevelDetails?: Details | null;
  bandwidthEstimate?: number;
  latency?: number;
}

const STATS_EVERY = 10; // ticks, so every five seconds
const BAD_STATUS = 1001;
const NO_ANSWER = 1002;
const UNREADABLE = 3014;
const CRITICAL = 2;

const PIECES: Record<string, string> = { main: "video", audio: "audio", subtitle: "text" };
const typeOf = (frag: Fragment) => PIECES[frag.type] ?? "segment";
/** What failed, by how the name of the error begins. Everything else that loads is a playlist. */
const REQUESTS: [name: RegExp, type: string][] = [
  [/^subtitle/, "text"],
  [/^keyLoad/, "key"],
  [/^keySystemL/, "licence"],
  [/^keySystemS/, "certificate"],
  [/./, "playlist"],
];

export const isHls = (player: object): player is HlsPlayer => typeof (player as HlsPlayer).attachMedia === "function" && typeof (player as HlsPlayer).on === "function" && "media" in player;

export function followHls(rec: Recorder, player: HlsPlayer): Adapter {
  const video = followVideo(rec, () => player.media, "hls.js", {});
  let height: number | null = null;
  let known = false; // is it written down whether this is a live channel?

  const source = (url: string) => {
    known = false;
    height = null;
    rec.note("source", { url: cleanUrl(url) });
  };
  const loaded = ({ live, totalduration, encryptedFragments }: Details) => {
    if (known) return;
    known = true;
    rec.note("loaded", { live, ks: encryptedFragments?.[0]?.decryptdata?.keyFormat || null, dur: live ? undefined : Math.round(totalduration) });
  };

  // Pieces that are on their way, one for picture and one for sound
  const coming = new Map<string, { frag: Fragment; noted?: number }>();
  const waiting = () => {
    const el = player.media;
    if (!el || el.paused || el.readyState > 2) return;
    for (const piece of coming.values()) {
      const { stats, url } = piece.frag;
      // Without a first byte, the server hasn't answered yet. Then it isn't a slow download.
      if (stats.loaded) noteWaiting(rec, piece, typeOf(piece.frag), cleanUrl(url), stats.loading.first || stats.loading.start);
    }
  };

  const arrived = (type: string, url: string, { loaded: bytes, loading }: Stats, hash?: string) =>
    rec.note("net", { type, url: cleanUrl(url), status: 200, bytes, ms: Math.max(0, Math.round(loading.end - loading.start)), hash });
  const playlist = (_: string, { details, stats }: Loaded) => {
    if (!details) return;
    if (stats) arrived("playlist", details.url, stats, fingerprint(new TextEncoder().encode(details.m3u8)));
    loaded(details);
  };

  const on: Record<string, (event: string, data: never) => void> = {
    hlsManifestLoading: (_, { url }: { url: string }) => {
      coming.clear();
      rec.state("loading");
      source(url);
    },
    hlsManifestLoaded: (_, { url, stats }: { url: string; stats?: Stats }) => stats && arrived("playlist", url, stats),
    hlsLevelLoaded: playlist,
    hlsAudioTrackLoaded: playlist,
    hlsLevelSwitched: (_, { level }: { level: number }) => {
      const to = player.levels?.[level];
      if (!to) return;
      rec.note("abr", { from: height, res: to.height || null, br: to.bitrate || null });
      height = to.height || null;
    },
    hlsFragLoading: (_, { frag }: { frag: Fragment }) => coming.set(frag.type, { frag }),
    hlsFragLoadEmergencyAborted: (_, { frag }: { frag: Fragment }) => coming.delete(frag.type),
    hlsFragLoaded: (_, { frag, part }: { frag: Fragment; part?: Fragment | null }) => {
      coming.delete(frag.type);
      const { url, stats } = part || frag;
      arrived(typeOf(frag), url, stats);
    },
    hlsKeyLoaded: () => rec.note("drm", { licence: "accepted" }),
    hlsError: (_, data: Failed) => {
      const { details, fatal, frag } = data;
      const late = /TimeOut$/.test(details);
      const unreadable = /ParsingError$/.test(details);
      const note = (severity: number) =>
        // The text of a network error may hold a whole address.
        rec.note("error", { code: details, from: "hls.js", severity, msg: data.type === "mediaError" && data.error ? cleanText(data.error.message) : undefined });
      if (frag) coming.delete(frag.type);
      if (late || unreadable || /(LoadError|RequestFailed)$/.test(details)) {
        const status = data.response?.code || (unreadable ? 200 : 0);
        const type = frag && /^frag/.test(details) ? typeOf(frag) : REQUESTS.find(([name]) => name.test(details))![1];
        const url = cleanUrl((data.part || frag || data.context || data).url ?? "");
        rec.note("net", { type, url, status, err: unreadable ? UNREADABLE : late ? TIMED_OUT : status >= 400 ? BAD_STATUS : NO_ANSWER });
        if (fatal) rec.note("gaveup", { type, url });
      } else if (details === "bufferStalledError") rec.note("stalled");
      else if (details === "bufferSeekOverHole") rec.note("gap");
      // Not errors: a cancelled request, a hole that the playlist announced, and a playlist without news.
      else if (!fatal && !/^(aborted|fragGap|playlistUnchangedError|bufferNudgeOnStall)$/.test(details)) note(1);
      if (!fatal) return;
      note(CRITICAL);
      rec.state("error");
      rec.fatal();
    },
  };
  for (const type in on) player.on(type, (on[type] = rec.safe(on[type] as (event: string, data: unknown) => void)));

  // The film may have been opened before we arrived.
  if (player.url) source(player.url);
  if (player.latestLevelDetails) loaded(player.latestLevelDetails);

  let ticks = 0;
  return {
    name: "hls.js",
    version: (player.constructor as { version?: string }).version,
    tick() {
      video.tick();
      waiting();
      if (ticks++ % STATS_EVERY || player.media?.paused !== false) return;
      rec.note("stats", { bw: Math.round(player.bandwidthEstimate || 0) || null, live: player.latency ? round(player.latency) : undefined });
    },
    detach() {
      for (const type in on) player.off(type, on[type]!);
      video.detach();
    },
  };
}
