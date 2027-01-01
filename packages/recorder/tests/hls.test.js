// The hls.js adapter against a stand-in player that sends the events hls.js 1.7 sends.
import assert from "node:assert/strict";
import test from "node:test";
import { followHls, isHls } from "../src/hls.ts";

function setup(extra = {}) {
  const notes = [];
  const listeners = new Map();
  const player = { media: null, attachMedia() {}, on: (type, fn) => listeners.set(type, fn), off: (type) => listeners.delete(type), levels: [{ height: 270, bitrate: 5e5 }, { height: 540, bitrate: 12e5 }], ...extra };
  const rec = {
    note: (k, data) => notes.push(JSON.parse(JSON.stringify({ k, ...data }))),
    state: (s) => notes.push({ k: "state", s }),
    sample: () => {},
    fatal: () => notes.push({ k: "FATAL" }),
    safe: (fn) => fn,
  };
  const adapter = followHls(rec, player);
  return { notes, player, adapter, listeners, send: (type, data) => listeners.get(type)?.(type, data) };
}
const stats = (start, end, loaded = 1000) => ({ loaded, loading: { start, first: start + 10, end } });
const piece = (type = "main") => ({ url: "https://cdn.com/v/7.mp4?token=SECRET", type, stats: stats(100, 350, 5000) });
const list = (m3u8, live = true) => ({ url: "https://cdn.com/v.m3u8?token=SECRET", m3u8, live, totalduration: 180.2, encryptedFragments: [] });
const fail = (details, more = {}) => ["hlsError", { type: "networkError", details, fatal: false, error: new Error("status 404 https://cdn.com/?token=SECRET"), ...more }];

test("it recognises hls.js by its shape, and leaves nothing behind", () => {
  const { player, adapter, listeners } = setup();
  assert.equal(isHls(player), true);
  assert.equal(isHls({ getMediaElement() {}, getStats() {} }), false);
  assert.ok(listeners.size > 5);
  adapter.detach();
  assert.equal(listeners.size, 0);
});

test("downloads are written down like Shaka's, without tokens", () => {
  const { notes, send } = setup();
  send("hlsManifestLoading", { url: "https://cdn.com/main.m3u8?token=SECRET" });
  send("hlsLevelLoaded", { details: list("#EXTM3U\n1.mp4"), stats: stats(0, 40, 300) });
  send("hlsLevelLoaded", { details: list("#EXTM3U\n1.mp4"), stats: stats(0, 40, 300) });
  send("hlsLevelLoaded", { details: list("#EXTM3U\n2.mp4"), stats: stats(0, 40, 300) });
  send("hlsFragLoaded", { frag: piece(), part: null });
  send("hlsFragLoaded", { frag: piece("audio"), part: null });
  const hashes = notes.filter((n) => n.hash).map((n) => n.hash);
  assert.equal(hashes[0], hashes[1]);
  assert.notEqual(hashes[1], hashes[2]);
  assert.deepEqual(notes.filter((n) => n.k === "loaded"), [{ k: "loaded", live: true, ks: null }]);
  assert.deepEqual(notes.at(-2), { k: "net", type: "video", url: "https://cdn.com/v/7.mp4", status: 200, bytes: 5000, ms: 250 });
  assert.equal(notes.at(-1).type, "audio");
  assert.ok(!JSON.stringify(notes).includes("SECRET"));
});

test("each kind of failure gets the same number as in Shaka", () => {
  const { notes, send } = setup();
  const last = () => notes.findLast((n) => n.k === "net");
  send(...fail("fragLoadError", { frag: piece(), response: { code: 404 } }));
  assert.deepEqual(last(), { k: "net", type: "video", url: "https://cdn.com/v/7.mp4", status: 404, err: 1001 });
  send(...fail("fragLoadError", { frag: piece("audio"), response: { code: 0 } }));
  assert.deepEqual([last().type, last().status, last().err], ["audio", 0, 1002]);
  send(...fail("fragLoadTimeOut", { frag: piece() }));
  assert.equal(last().err, 1003);
  send(...fail("fragParsingError", { type: "mediaError", frag: piece() }));
  assert.deepEqual([last().status, last().err], [200, 3014]);
  send(...fail("levelLoadError", { url: "https://cdn.com/v.m3u8", response: { code: 500 } }));
  assert.deepEqual([last().type, last().status], ["playlist", 500]);
  send(...fail("keySystemLicenseRequestFailed", { type: "keySystemError", fatal: true, response: { code: 403 } }));
  assert.deepEqual([last().type, last().status], ["licence", 403]);
  assert.ok(!JSON.stringify(notes).includes("SECRET"));
});

test("a fatal error stops the video, and what isn't an error stays out", () => {
  const { notes, send } = setup();
  for (const details of ["aborted", "fragGap", "playlistUnchangedError", "bufferNudgeOnStall"]) send(...fail(details));
  assert.deepEqual(notes, []);
  send(...fail("fragLoadError", { fatal: true, frag: piece(), response: { code: 404 } }));
  assert.deepEqual(notes.map((n) => n.k), ["net", "gaveup", "error", "state", "FATAL"]);
  assert.deepEqual(notes[2], { k: "error", code: "fragLoadError", from: "hls.js", severity: 2 });
});

test("attached late, it still knows the film", () => {
  const { notes } = setup({ url: "https://cdn.com/main.m3u8", latestLevelDetails: list("", false) });
  assert.deepEqual(notes, [{ k: "source", url: "https://cdn.com/main.m3u8" }, { k: "loaded", live: false, ks: null, dur: 180 }]);
});

test("quality changes, and a slow piece during a freeze", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const media = Object.assign(new EventTarget(), { paused: false, readyState: 4, currentTime: 1, buffered: { length: 0 } });
  const { notes, adapter, send } = setup({ media });
  send("hlsLevelSwitched", { level: 1 });
  send("hlsLevelSwitched", { level: 0 });
  assert.deepEqual(notes.filter((n) => n.k === "abr"), [{ k: "abr", from: null, res: 540, br: 12e5 }, { k: "abr", from: 540, res: 270, br: 5e5 }]);
  const slow = { ...piece(), stats: { loaded: 0, loading: { start: 100, first: 0, end: 0 } } };
  const waits = () => notes.filter((n) => n.k === "waiting");
  send("hlsFragLoading", { frag: slow });
  now = 5000;
  media.readyState = 2;
  adapter.tick();
  assert.equal(waits().length, 0); // the server hasn't answered yet
  slow.stats.loaded = 10;
  slow.stats.loading.first = 1000;
  adapter.tick();
  assert.deepEqual(waits(), [{ k: "waiting", type: "video", url: "https://cdn.com/v/7.mp4", ms: 4000 }]);
  send("hlsFragLoaded", { frag: slow });
  now = 9000;
  adapter.tick();
  assert.equal(waits().length, 1);
});
