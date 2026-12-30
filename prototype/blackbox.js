// Prototype recorder and diagnosis. `record` only reads the player; `diagnose` only reads the recording.
const KEEP_MS = 5 * 60 * 1000;

// Takes the app's own Shaka player. Nothing is imported from Shaka: the video comes from the player itself.
export function record({ player, onEvent }) {
  const video = player.getMediaElement();
  const RT = { SEGMENT: 1, LICENSE: 2 }; // shaka.net.NetworkingEngine.RequestType
  const t0 = performance.now();
  let events = [];
  let last = {};
  const t = () => Math.round(performance.now() - t0);
  const add = (k, data) => {
    const e = { t: t(), k, ...data };
    events.push(e);
    if (events[0].t < e.t - KEEP_MS) events = events.filter((x) => x.t >= e.t - KEEP_MS);
    onEvent?.(e);
  };
  // An adapter must never throw into the player.
  const safe = (fn) => (e) => { try { fn(e); } catch (err) { console.warn("blackbox", err); } };
  const path = (uri) => uri.replace(/[?#].*$/, "").replace(/^\w+:\/\/[^/]*/, "");
  const what = (type, request, context) => {
    if (type === RT.LICENSE) return "licence";
    if (type !== RT.SEGMENT) return "playlist";
    return context?.stream?.type ?? (/\/au\//.test(request.uris[0]) ? "audio" : "video");
  };
  const buffer = () => {
    const b = video.buffered;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= video.currentTime + 0.2 && b.end(i) >= video.currentTime) return Math.max(0, b.end(i) - video.currentTime);
    return 0;
  };
  const sample = () => {
    const v = player.getVariantTracks().find((x) => x.active);
    const s = player.getStats();
    add("sample", {
      pos: +video.currentTime.toFixed(2), buf: +buffer().toFixed(2), res: v?.height ?? null, br: v?.bandwidth ?? null,
      bwEst: Math.round(s.estimatedBandwidth || 0), dropped: s.droppedFrames || 0, paused: video.paused,
    });
  };
  const on = {
    downloadcompleted: (e) => add("net", { type: what(e.requestType, e.request, e.context), url: path(e.request.uris[0]), status: 200, bytes: e.response.data?.byteLength ?? 0, ms: Math.round(e.response.timeMs ?? 0) }),
    downloadfailed: (e) => {
      if (e.aborted || !e.error || e.error.code === 7001) return; // aborted by the player itself, not a failure
      if (e.error.code === 1010) return add("gaveup", { type: what(e.requestType, e.request, e.context), url: path(e.request.uris[0]) }); // retries used up, not a request
      add("net", { type: what(e.requestType, e.request, e.context), url: path(e.request.uris[0]), status: e.httpResponseCode || 0, err: e.error?.code ?? null });
    },
    buffering: (e) => {
      const s = e.buffering ? "buffering" : "playing";
      if (last.s !== s) add("state", { s: (last.s = s), buf: +buffer().toFixed(2) });
    },
    adaptation: () => {
      const v = player.getVariantTracks().find((x) => x.active);
      if (v && last.res !== v.height) { add("abr", { from: last.res ?? null, to: v.height, bitrate: v.bandwidth }); last.res = v.height; }
    },
    error: (e) => add("error", { code: e.detail?.code, category: e.detail?.category, severity: e.detail?.severity }),
  };
  for (const k in on) player.addEventListener(k, (on[k] = safe(on[k])));
  const onSeek = safe(() => add("seek", { to: +video.currentTime.toFixed(2) }));
  video.addEventListener("seeking", onSeek);
  const timer = setInterval(safe(sample), 500); // keeps running during a stall: that is when it matters most
  add("state", { s: "loading" });
  return {
    mark: (name) => add("mark", { name }),
    get events() { return events; },
    stop() { clearInterval(timer); video.removeEventListener("seeking", onSeek); for (const k in on) player.removeEventListener(k, on[k]); },
  };
}

// A freeze is buffering after playback began, unless the viewer had just jumped to another point.
export const isFreeze = (events, e) =>
  e.k === "state" && e.s === "buffering" && events.some((x) => x.k === "state" && x.s === "playing" && x.t < e.t) &&
  !events.some((x) => x.k === "seek" && x.t <= e.t + 50 && x.t > e.t - 1500);

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mbps = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + " Mbps" : Math.round(b / 1e3) + " kbps");

export function diagnose(events) {
  const net = events.filter((e) => e.k === "net");
  const media = net.filter((e) => e.type === "video" || e.type === "audio");
  const freeze = events.findLast((e) => isFreeze(events, e));
  const bad = media.filter((e) => e.status !== 200);
  const from = bad[0]?.t ?? Infinity;
  const okAfter = (type) => net.filter((e) => e.type === type && e.status === 200 && e.t > from).length;
  const http = bad.filter((e) => e.status >= 400);
  const none = bad.filter((e) => e.status === 0);
  const until = freeze?.t ?? events.at(-1)?.t ?? 0;
  const recent = media.filter((e) => e.status === 200 && e.ms > 0 && e.t > until - 20000);
  const slowest = [...recent].sort((a, b) => b.ms - a.ms)[0];
  const speed = slowest ? (slowest.bytes * 8000) / slowest.ms : 0;
  const need = Math.min(...events.filter((e) => e.k === "sample" && e.br).map((e) => e.br));
  const gap = freeze && bad.length ? Math.round((freeze.t - from) / 1000) : null;
  const out = { freeze, first: bad[0] ?? null, checks: [], id: "none" };
  const check = (ok, text) => out.checks.push({ ok, text });

  if (http.length && http.length >= none.length) {
    const type = http[0].type, files = new Set(http.map((e) => e.url)).size;
    Object.assign(out, {
      id: "missing", title: "A piece of video was missing",
      why: `The server said “${http[0].status === 404 ? "not found (404)" : "error " + http[0].status}” for ${http[0].url.match(/(\d+)\.mp4$/) ? `${type} piece ${http[0].url.match(/(\d+)\.mp4$/)[1]}` : "a file"}. The player tried ${http.length} times, across ${files} file${files > 1 ? "s" : ""}.${gap ? ` It ran out of saved video ${gap} seconds later and froze.` : ""}`,
      fix: "Make sure every piece is uploaded before the playlist lists it, and that your CDN isn’t deleting pieces early.",
    });
    check(false, `${http.length} ${type} requests failed with ${http[0].status}`);
    const n = okAfter(type === "video" ? "audio" : "video");
    check(true, n ? `Connection was fine: ${n} ${type === "video" ? "audio" : "video"} ${n > 1 ? "pieces" : "piece"} still loaded` : "The internet was working: the server answered every request");
  } else if (none.length) {
    Object.assign(out, {
      id: "offline", title: "The connection dropped",
      why: `Every request stopped getting an answer, for sound and picture alike${gap ? `. Saved video covered it for ${gap} seconds, then the picture froze` : ""}.`,
      fix: "Show a “reconnecting” message and retry when the browser’s online event fires, instead of ending on an error.",
    });
    check(false, `${none.length} requests got no answer at all`);
    check(true, "No error replies from the server, so the files are probably fine");
  } else if (freeze && speed && speed < need) {
    Object.assign(out, {
      id: "slow", title: "The network was too slow",
      why: `The internet speed was about ${mbps(speed)}, but the lowest quality used needs ${mbps(need)}. The player used up its saved video faster than new pieces arrived.`,
      fix: "Add a lower quality for slow networks, and save more seconds ahead on this kind of device.",
    });
    check(false, `Slowest piece took ${(slowest.ms / 1000).toFixed(1)} s to load`);
    check(true, "No request failed, so the files are there");
  } else {
    Object.assign(out, {
      id: "none", title: freeze ? "Playback froze, cause unclear" : "No playback fault found",
      why: freeze ? "The picture stopped, but the recording doesn’t show a failed or slow request." : "Every request succeeded and the picture never froze while recording. If the viewer still saw a problem, it was probably outside the player.",
      fix: "Compare with a recording from the affected device.",
    });
    check(true, `${media.length} pieces loaded without a failure`);
  }
  const drops = events.filter((e) => e.k === "sample").at(-1)?.dropped ?? 0;
  check(drops < 30, drops ? `${drops} dropped frames` : "No dropped frames");
  check(true, net.some((e) => e.type === "licence") ? "Copy protection requests were seen" : "No copy protection on this stream");
  out.kb = Math.round(sum(net.map((e) => e.bytes || 0)) / 1024);
  return out;
}
