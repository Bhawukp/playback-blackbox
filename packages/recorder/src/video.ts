/* Listens to a <video>. Used alone for a plain <video>, and underneath the adapter for Shaka. */
import { cleanText, cleanUrl } from "./redact.ts";
import { round, type Adapter, type Recorder } from "./recorder.ts";

export interface VideoExtras {
  /** True while the player itself says that it is waiting for data. */
  waiting?(): boolean;
}

/** Seconds of video already downloaded past the current picture. */
function savedAhead(video: HTMLMediaElement): number {
  const { buffered, currentTime } = video;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.2 && buffered.end(i) >= currentTime) return round(buffered.end(i) - currentTime);
  }
  return 0;
}

/** `find` is asked again every half second, because an app may connect its <video> later or swap it. */
export function followVideo(rec: Recorder, find: () => HTMLMediaElement | null, name: string, extras?: VideoExtras): Adapter {
  let video: HTMLMediaElement | null = null;
  let height = 0;
  const plain = !extras;

  const on: Record<string, () => void> = {
    playing: () => rec.state(extras?.waiting?.() ? "buffering" : "playing"),
    waiting: () => rec.state("buffering"),
    pause: () => video && !video.ended && rec.state("paused"),
    ended: () => rec.state("ended"),
    seeking: () => rec.note("seek", { to: round(video!.currentTime) }),
    error: () => {
      const error = video?.error;
      if (!error) return;
      rec.state("error");
      rec.note("error", { code: error.code, from: "video", msg: cleanText(error.message) });
      if (plain) rec.fatal();
    },
  };
  if (plain) {
    on.loadstart = () => {
      rec.state("loading");
      rec.note("source", { url: cleanUrl(video!.currentSrc) });
    };
    // The browser is asking for data and gets none.
    on.stalled = () => rec.note("stalled");
    on.resize = () => {
      const to = (video as HTMLVideoElement).videoHeight;
      if (to && to !== height) rec.note("abr", { from: height || null, res: to });
      height = to;
    };
  }
  for (const type in on) on[type] = rec.safe(on[type]!);

  // A plain <video> hides its requests, but the browser can tell us how the file itself was delivered.
  let requests: PerformanceObserver | undefined;
  if (plain && typeof PerformanceObserver === "function") {
    requests = new PerformanceObserver(
      rec.safe((list: PerformanceObserverEntryList) => {
        for (const entry of list.getEntries() as (PerformanceResourceTiming & { responseStatus?: number })[]) {
          if (entry.initiatorType !== "video" && entry.initiatorType !== "audio") continue;
          rec.note("net", { type: "file", url: cleanUrl(entry.name), status: entry.responseStatus || null, bytes: entry.encodedBodySize, ms: Math.round(entry.duration) });
        }
      }),
    );
    requests.observe({ type: "resource" });
  }

  const release = () => {
    if (video) for (const type in on) video.removeEventListener(type, on[type]!);
    video = null;
  };

  const follow = () => {
    const now = find();
    if (now === video) return;
    release();
    video = now;
    if (!video) return;
    for (const type in on) video.addEventListener(type, on[type]!);
    // The player may have been running before we arrived.
    if (video.error) on.error!();
    else if (video.readyState > 2) rec.state(video.ended ? "ended" : video.paused ? "paused" : "playing");
    else rec.state("loading");
    if (plain) {
      if (video.currentSrc) rec.note("source", { url: cleanUrl(video.currentSrc) });
      on.resize!();
    }
  };
  follow();

  return {
    name,
    tick() {
      follow();
      if (!video) return;
      const frames = (video as HTMLVideoElement).getVideoPlaybackQuality?.();
      rec.sample({
        pos: round(video.currentTime),
        buf: savedAhead(video),
        paused: video.paused,
        res: (video as HTMLVideoElement).videoHeight || null,
        ...(frames ? { dropped: frames.droppedVideoFrames, decoded: frames.totalVideoFrames } : {}),
      });
    },
    detach() {
      release();
      requests?.disconnect();
    },
  };
}
