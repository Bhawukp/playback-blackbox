import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { diagnose, tellStory } from "diagnose";
import { readReport } from "playback-blackbox/format";

/* Real recordings, made in Chrome on the test page. Only the server's name was changed. */
const RECORDINGS = {
  "missing-piece": "server",
  "connection-lost": "connection",
  "connection-lost-plain-video": "connection",
  "slow-internet": "slow",
  "slow-internet-plain-video": "slow",
  "connection-cut-plain-video": "connection", // found by the accuracy test
  "slow-start-plain-video": "slow", // found by the accuracy test
  "slow-plain-video-in-steps": "slow", // found by the accuracy test
  "damaged-pieces": "server", // found by the accuracy test
  "damaged-pieces-restart": "server", // found by the accuracy test
  "licence-refused": "licence",
  "live-stopped": "stale",
  "healthy-live": null,
  "healthy-protected": null,
  "healthy-jump-pause-reload": null,
};
for (const [name, cause] of Object.entries(RECORDINGS)) {
  test(`real recording, ${name}: ${cause ?? "no problem"}`, async () => {
    const { notes, problems } = await readReport(new Blob([await readFile(new URL(`recordings/${name}.blackbox`, import.meta.url))]));
    assert.deepEqual(problems, []);
    const story = tellStory(notes);
    const { cause: found, others } = diagnose(notes, story);
    assert.equal(found?.id ?? null, cause, `${story.headline}: ${found?.because}`);
    assert.deepEqual(others, []);
    assert.equal(story.trouble, cause !== null);
  });
}

/* Made-up recordings, for cases that look like something else. */
const state = (t, s) => ({ t, k: "state", s });
const opened = (extra = {}) => [state(0, "loading"), { t: 1, k: "source", url: "/a.m3u8" }, { t: 100, k: "abr", from: null, res: 720, br: 3e6 }, { t: 110, k: "loaded", live: false, ks: null, ...extra }, state(200, "playing")];
const net = (t, type, extra = {}) => ({ t, k: "net", type, url: `https://a.com/${type}/${Math.round(t / 1000)}.mp4`, status: 200, bytes: 750_000, ms: 400, ...extra });
const failed = (t, type, extra = {}) => ({ t, k: "net", type, url: `https://a.com/${type}/9.mp4`, status: 404, err: 1001, ...extra });
/** Plays from 0.2 s until `freeze`, then stands still until `end`. `buf` says how much is saved at each moment. */
const play = (freeze, end, buf) => {
  const list = [];
  for (let t = 500; t <= end; t += 500) list.push({ t, k: "sample", pos: Math.min(t, freeze) / 1000, buf: buf(t), res: 720, paused: false });
  return freeze < end ? [...list, state(freeze, "buffering"), { t: end, k: "report" }] : [...list, { t: end, k: "report" }];
};
const drains = (freeze) => (t) => Math.max(0.2, Math.min(10, (freeze - t) / 1000));
const pieces = (from, to, extra) => Array.from({ length: Math.floor((to - from) / 2000) }, (_, i) => net(from + i * 2000, "video", extra));
const ask = (...parts) => diagnose(parts.flat().sort((a, b) => a.t - b.t));
const idOf = (result) => result.cause?.id ?? null;

test("missing subtitles don't freeze a video", () => {
  const result = ask(opened(), pieces(300, 9000), failed(5000, "text"), play(12000, 16000, drains(12000)));
  assert.equal(idOf(result), null);
});

test("a failure that didn't stop the saved seconds from growing isn't blamed", () => {
  // One quality's playlist is missing at 3 s. The video goes on for 40 s, and then the internet gets slow.
  const saved = (t) => (t < 4000 ? 4 : t < 30000 ? 10 : drains(40000)(t));
  const result = ask(opened(), failed(3000, "playlist"), pieces(4000, 30000), net(38000, "video", { ms: 8000 }), play(40000, 45000, saved));
  assert.equal(idOf(result), "slow");
});

test("one server that never answers isn't a lost connection", () => {
  const quiet = [5000, 5500, 6200].map((t) => failed(t, "video", { status: 0, err: 1002 }));
  const result = ask(opened(), pieces(300, 5000), quiet, [6000, 8000, 10000].map((t) => net(t, "audio")), play(12000, 16000, drains(12000)));
  assert.equal(idOf(result), "server");
  assert.match(result.cause.because, /never answered/);
  assert.match(result.cause.fix, /CORS/);
});

test("an address that never answered from the start: we don't claim that the viewer was offline", () => {
  const result = ask(state(0, "loading"), { t: 1, k: "source", url: "/a.m3u8" }, failed(100, "playlist", { status: 0, err: 1002 }), state(900, "error"), { t: 900, k: "error", code: 1002, from: "shaka" }, { t: 4000, k: "report" });
  assert.equal(idOf(result), "server");
  assert.ok(result.cause.checks.some((c) => !c.ok && /can’t be sure/.test(c.text)));
});

test("when the device says that it is offline, all checks agree", () => {
  const quiet = [5000, 5500].map((t) => failed(t, "video", { status: 0, err: 1002 }));
  const result = ask(opened(), pieces(300, 4500), { t: 4900, k: "page", a: "offline" }, quiet, play(12000, 16000, drains(12000)));
  assert.equal(idOf(result), "connection");
  assert.ok(result.cause.checks.every((c) => c.ok));
});

test("offline for a moment, long before the freeze, isn't the cause", () => {
  const result = ask(opened(), { t: 3000, k: "page", a: "offline" }, { t: 4000, k: "page", a: "online" }, pieces(5000, 20000), failed(21000, "video", { status: 503 }), play(30000, 35000, (t) => (t < 20000 ? 10 : drains(30000)(t))));
  assert.equal(idOf(result), "server");
  assert.match(result.cause.because, /server failed/);
});

test("a plain video on a very slow connection, reported right after the freeze", () => {
  // Only a tenth of a second arrives for each second. Nothing can be seen of that in the second after the freeze.
  const plain = [state(0, "loading"), { t: 1, k: "source", url: "/a.mp4" }, state(200, "playing")];
  const saved = (freeze) => (t) => Math.max(1, 1 + (freeze - t) * 0.0009);
  const result = ask(plain, play(9000, 10000, saved(9000)));
  assert.equal(idOf(result), "slow");
  // Later, it is clear that nothing came at all. Then we don't call it slow.
  assert.equal(idOf(ask(plain, play(9000, 16000, saved(9000)))), null);
});

test("a film that ends far too early isn't a normal end", () => {
  const film = (dur) => [...opened({ dur }), ...pieces(300, 29000), ...play(30000, 30000, drains(30000)), state(30000, "ended"), { t: 32000, k: "report" }];
  const early = tellStory(film(180).sort((a, b) => a.t - b.t));
  assert.equal(early.headline, "The video ended too early");
  assert.match(early.detail, /stopped at 30 seconds, but it is 3 min/);
  assert.equal(tellStory(film(31).sort((a, b) => a.t - b.t)).trouble, false);
  // Older reports don't hold the length.
  assert.equal(tellStory(film(undefined).sort((a, b) => a.t - b.t)).trouble, false);
});

test("a long wait after a jump is a freeze, also when the player gives up and pauses", () => {
  const jump = (wait) => tellStory([...opened(), ...play(9000, 9000, () => 5), { t: 9100, k: "seek", to: 60 }, state(9110, "buffering"), state(9110 + wait, "paused"), { t: 9600 + wait, k: "report" }].sort((a, b) => a.t - b.t));
  assert.equal(jump(12000).trouble, true);
  assert.equal(jump(2000).trouble, false);
});

test("a freeze with plenty saved isn't slow internet: we don't know", () => {
  const result = ask(opened(), pieces(300, 9000, { ms: 9000 }), play(9000, 14000, () => 9));
  assert.equal(idOf(result), null);
  assert.ok(result.ruledOut.some((x) => /still had saved video/.test(x)));
});

test("a freeze with fast downloads and no failure: we don't know, and say what it wasn't", () => {
  const result = ask(opened(), pieces(300, 9000), play(12000, 16000, drains(12000)));
  assert.equal(idOf(result), null);
  assert.ok(result.ruledOut.length >= 4);
});

test("a slow server on a fast connection isn't called slow internet", () => {
  const result = ask(opened(), pieces(300, 5000), failed(14000, "video", { status: 0, err: 1003 }), play(12000, 16000, drains(12000)));
  assert.equal(idOf(result), "slow");
  assert.equal(result.cause.because, "the server was too slow");
});

test("a report that comes before the slow piece does still knows that a piece was slow", () => {
  const coming = (t, ms) => ({ t, k: "waiting", type: "video", url: "https://a.com/video/9.mp4", ms });
  const freeze = play(12000, 16000, drains(12000));
  const result = ask(opened(), pieces(300, 5000), coming(13000, 5000), coming(15000, 7000), freeze);
  assert.equal(idOf(result), "slow");
  assert.equal(result.cause.because, "a piece of it arrived too slowly");
  assert.ok(result.cause.checks.some((c) => /^Video piece 9 had been arriving for 7/.test(c.text)));
  // It did arrive, quickly enough: then it isn't evidence.
  assert.equal(idOf(ask(opened(), pieces(300, 5000), coming(13000, 2100), net(14000, "video", { url: "https://a.com/video/9.mp4" }), freeze)), null);
  // An error is the better explanation.
  assert.notEqual(idOf(ask(opened(), pieces(300, 5000), coming(13000, 5000), failed(8000, "video", { url: "https://a.com/video/8.mp4" }), freeze)), "slow");
});

const list = (t, hash, url = "/live.m3u8") => ({ t, k: "net", type: "playlist", url, status: 200, bytes: 500, ms: 20, hash });
test("a live playlist that changes slowly is healthy", () => {
  // Pieces of six seconds: the player asks every two seconds, so most answers are the same.
  const lists = Array.from({ length: 10 }, (_, i) => list(1000 + i * 2000, `h${Math.floor(i / 3)}`));
  const result = ask(opened({ live: true }), lists, pieces(300, 9000), play(20000, 24000, drains(20000)));
  assert.notEqual(idOf(result), "stale");
});

test("a DASH channel whose playlist never changes is healthy", () => {
  const lists = Array.from({ length: 10 }, (_, i) => list(1000 + i * 2000, "same", "/live.mpd"));
  const result = ask(opened({ live: true }), lists, pieces(300, 9000), play(20000, 24000, drains(20000)));
  assert.equal(idOf(result), null, JSON.stringify(result.cause));
});

test("a quality that the player no longer uses doesn't count as a stopped channel", () => {
  const old = [1000, 3000, 5000, 7000].map((t) => list(t, "old", "/hi.m3u8"));
  const now = Array.from({ length: 12 }, (_, i) => list(8000 + i * 2000, `n${i}`, "/lo.m3u8"));
  const result = ask(opened({ live: true }), old, now, pieces(300, 20000), play(30000, 34000, drains(30000)));
  assert.equal(idOf(result), null);
  assert.ok(result.ruledOut.some((x) => /kept changing/.test(x)));
});

test("a licence that runs out, and a screen that isn't allowed", () => {
  const base = [opened({ ks: "com.widevine.alpha" }), pieces(300, 9000), play(9000, 14000, () => 9)];
  assert.match(ask(...base, { t: 8900, k: "drm", keys: ["expired"] }).cause.because, /ran out/);
  assert.match(ask(...base, { t: 8900, k: "drm", keys: ["output-restricted"] }).cause.because, /isn’t allowed/);
});

test("the wrong film isn't blamed: an earlier video on the same page had the missing piece", () => {
  const later = [state(10000, "loading"), { t: 10001, k: "source", url: "/b.m3u8" }, { t: 10100, k: "loaded", live: false, ks: null }, state(10200, "playing")];
  const result = ask(opened(), failed(5000, "video"), play(16000, 20000, (t) => (t < 10000 ? 5 : drains(16000)(t))), later);
  assert.equal(idOf(result), null);
});

test("different answers from a server get different advice", () => {
  const cause = (status) => ask(opened(), pieces(300, 5000), failed(6000, "video", { status }), play(12000, 16000, drains(12000))).cause;
  assert.match(cause(403).because, /refused/);
  assert.match(cause(403).fix, /token/);
  assert.match(cause(500).because, /server failed/);
  assert.match(cause(429).fix, /too many requests/);
});

test("the error codes are explained, and unknown ones are left out", () => {
  const { errors } = ask(opened(), play(9000, 14000, () => 9), { t: 9100, k: "error", code: 3016, from: "shaka" }, { t: 9100, k: "error", code: 9999, from: "shaka" }, { t: 9200, k: "error", code: 3, from: "video" });
  assert.deepEqual(errors.map((e) => e.code), [3016, 3]);
});

test("nothing from a strange file reaches our sentences", () => {
  const evil = "<img src=x>";
  const odd = { type: evil, url: evil, status: evil, err: evil, hash: evil, keys: [evil], ks: evil, live: evil, br: evil, bytes: evil, ms: evil, a: evil, from: evil, code: evil };
  const kinds = ["net", "gaveup", "error", "drm", "loaded", "abr", "page", "stats", "source", "seek"];
  const result = ask(opened(), kinds.map((k, i) => ({ t: 3000 + i, k, ...odd })), play(9000, 14000, drains(9000)));
  const { cause, ...rest } = result;
  assert.doesNotMatch(JSON.stringify([{ ...cause, urls: [] }, rest]), /<img/);
});

test("an error of hls.js is read like Shaka's, and a made-up name never reaches a sentence", () => {
  const error = (code) => ({ t: 11900, k: "error", code, from: "hls.js", severity: 2 });
  const freeze = play(12000, 16000, drains(12000));
  const locked = ask(opened({ ks: "com.widevine.alpha" }), pieces(300, 9000), error("keySystemSessionUpdateFailed"), freeze);
  assert.equal(idOf(locked), "licence");
  assert.deepEqual(locked.errors.map((e) => e.code), ["keySystemSessionUpdateFailed"]);
  const refused = ask(opened(), pieces(300, 9000), error("bufferAppendError"), freeze);
  assert.equal(idOf(refused), "server");
  const notes = [opened(), error("<b>toString</b>"), error("constructor"), freeze].flat().sort((a, b) => a.t - b.t);
  assert.ok(!/<b>|constructor/.test(JSON.stringify([tellStory(notes).moments, diagnose(notes)])));
});
