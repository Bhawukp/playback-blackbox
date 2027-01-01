// The Shaka adapter against a stand-in player that sends the events Shaka documents.
import assert from "node:assert/strict";
import test from "node:test";
import { fingerprint, followShaka, isShaka } from "../src/shaka.ts";

function setup() {
  const notes = [];
  const player = Object.assign(new EventTarget(), {
    getMediaElement: () => null,
    getStats: () => ({}),
    isBuffering: () => false,
    isLive: () => false,
  });
  const rec = {
    note: (k, data) => notes.push(JSON.parse(JSON.stringify({ k, ...data }))), // the way a report stores it
    state: (s) => notes.push({ k: "state", s }),
    sample: () => {},
    fatal: () => notes.push({ k: "FATAL" }),
    safe: (fn) => fn,
  };
  const adapter = followShaka(rec, player);
  const send = (type, data) => player.dispatchEvent(Object.assign(new Event(type), data));
  return { notes, player, adapter, send };
}
const request = { uris: ["https://cdn.com/video/7.mp4?token=SECRET"] };
const context = { stream: { type: "video" } };

test("it recognises Shaka by its shape, without importing it", () => {
  assert.equal(isShaka(setup().player), true);
  assert.equal(isShaka({ attachMedia() {}, media: null }), false);
});

test("a failed download is written down without its token", () => {
  const { notes, send } = setup();
  send("downloadfailed", { requestType: 1, request, context, error: { code: 1001 }, httpResponseCode: 404, aborted: false });
  assert.deepEqual(notes, [{ k: "net", type: "video", url: "https://cdn.com/video/7.mp4", status: 404, err: 1001 }]);
});

test("a piece that is still arriving during a freeze is written down, and forgotten when it's done", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const { notes, player, adapter, send } = setup();
  send("downloadheadersreceived", { requestType: 1, request });
  send("downloadheadersreceived", { requestType: 0, request: { uris: ["/a.m3u8"] } });
  now = 5000;
  adapter.tick(); // not frozen
  player.isBuffering = () => true;
  const waits = () => notes.filter((n) => n.k === "waiting");
  for (let i = 0; i < 4; i++, now += 500) adapter.tick();
  assert.deepEqual(waits(), [{ k: "waiting", type: "segment", url: "https://cdn.com/video/7.mp4", ms: 5000 }]);
  adapter.tick();
  assert.equal(waits().length, 2); // every two seconds
  send("downloadcompleted", { requestType: 1, request, context, response: { status: 200 } });
  now += 9000;
  adapter.tick();
  assert.equal(waits().length, 2);
});

test("cancelled requests are not failures, and giving up is not one more failure", () => {
  const { notes, send } = setup();
  send("downloadfailed", { requestType: 1, request, context, error: { code: 7001 }, httpResponseCode: 0, aborted: false });
  send("downloadfailed", { requestType: 1, request, context, error: { code: 1010 }, httpResponseCode: 404, aborted: false });
  assert.deepEqual(notes.map((n) => n.k), ["gaveup"]);
});

test("a request that timed out is a failure, although Shaka calls it aborted", () => {
  const { notes, send } = setup();
  send("downloadfailed", { requestType: 1, request, context, error: { code: 7001 }, httpResponseCode: 0, aborted: true });
  assert.deepEqual(notes, [{ k: "net", type: "video", url: "https://cdn.com/video/7.mp4", status: 0, err: 1003 }]);
});

test("other requests that the app makes through Shaka are ignored", () => {
  const { notes, send } = setup();
  send("downloadcompleted", { requestType: 3, request, response: {} });
  assert.deepEqual(notes, []);
});

test("licences: only size and status are kept, never the contents", () => {
  const { notes, send } = setup();
  send("downloadcompleted", { requestType: 2, request, response: { status: 200, data: new TextEncoder().encode("PRIVATE").buffer, timeMs: 12.4 } });
  assert.deepEqual(notes, [{ k: "net", type: "licence", url: "https://cdn.com/video/7.mp4", status: 200, bytes: 7, ms: 12 }]);
});

test("a serious error can start an automatic report, a small one can't", () => {
  const { notes, send } = setup();
  send("error", { detail: { code: 1001, category: 1, severity: 1, data: ["https://a.com?token=SECRET"] } });
  assert.deepEqual(notes.map((n) => n.k), ["error"]);
  send("error", { detail: { code: 3016, category: 3, severity: 2, data: [3, null, "decode failed"] } });
  assert.deepEqual(notes.slice(1).map((n) => n.k), ["error", "state", "FATAL"]);
  assert.doesNotMatch(JSON.stringify(notes), /SECRET/);
});

test("a playlist fingerprint changes when its start or end changes", () => {
  const list = new Uint8Array(20_000).fill(65);
  const same = fingerprint(list.buffer);
  assert.equal(fingerprint(new Uint8Array(list).buffer), same);
  for (const i of [0, 4000, 19_999]) assert.notEqual(fingerprint(Uint8Array.from(list, (b, j) => (j === i ? 66 : b)).buffer), same);
});

test("after detaching, nothing is written", () => {
  const { notes, adapter, send } = setup();
  adapter.detach();
  send("buffering", { buffering: true });
  send("downloadcompleted", { requestType: 1, request, context, response: {} });
  assert.deepEqual(notes, []);
});
