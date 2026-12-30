import assert from "node:assert/strict";
import test from "node:test";
import { lookAt, tellStory } from "diagnose";

const state = (t, s) => ({ t, k: "state", s });
const sample = (t, pos, buf = 8) => ({ t, k: "sample", pos, buf, res: 536, paused: false });
/** Readings every half second. `speed` 0 means that the picture stands still. */
const readings = (from, to, pos, speed = 1, buf = 8) => {
  const list = [];
  for (let t = from; t <= to; t += 500) list.push(sample(t, pos + (speed * (t - from)) / 1000, buf));
  return list;
};
const net = (t, extra = {}) => ({ t, k: "net", type: "video", url: "https://a.com/hi/00011.mp4", status: 200, ms: 50, ...extra });
const tell = (...notes) => tellStory(notes.flat(2).sort((a, b) => a.t - b.t));
const sights = (story) => story.spans.map((s) => s.is);
const texts = (story) => story.moments.map((m) => m.text);

const missing = [
  state(0, "loading"), state(400, "playing"), readings(500, 16000, 0),
  net(9000, { status: 404, err: 1001 }), net(9400, { status: 404, err: 1001 }), net(9900, { status: 404, err: 1001, url: "https://a.com/lo/11.mp4" }),
  { t: 9901, k: "gaveup", type: "video", url: "https://a.com/hi/11.mp4" },
  { t: 12000, k: "error", code: 1001, from: "shaka", severity: 2 }, state(12000, "error"),
  state(16200, "buffering"), readings(16500, 21000, 15.7, 0, 0.4), { t: 21100, k: "report" },
];

test("a missing piece: the headline, the first sign, and one line for many tries", () => {
  const story = tell(missing);
  assert.equal(story.headline, "The video froze and didn’t come back");
  assert.match(story.detail, /^The first sign of trouble came 7\.2 seconds earlier: video piece 11 wasn’t found \(404\)\. The picture had been still for 4\.9 seconds/);
  assert.equal(story.focus, 16200);
  assert.deepEqual(story.moments.find((m) => /404/.test(m.text)), { t: 9000, text: "Video piece 11 wasn’t found (404)", tone: "bad", times: 3 });
  assert.ok(texts(story).includes("The player gave up on video piece 11"));
});

test("after an error, saved video keeps playing: the viewer sees no error yet", () => {
  const story = tell(missing);
  assert.deepEqual(sights(story), ["loading", "playing", "frozen"]);
  assert.equal(lookAt(story, 14000).is, "playing");
});

test("an error that stops the picture is an error on screen", () => {
  const story = tell(state(0, "loading"), state(400, "playing"), readings(500, 5000, 0), state(5100, "error"), { t: 5100, k: "error", code: 3, from: "video" }, readings(5500, 9000, 4.5, 0));
  assert.deepEqual(sights(story), ["loading", "playing", "error"]);
  assert.equal(story.headline, "The video stopped with an error");
  assert.match(story.detail, /The browser gave error 3\. No download had failed/);
});

test("an error before the first picture: it never started", () => {
  const story = tell(state(0, "loading"), net(100, { type: "playlist", status: 503, err: 1001 }), state(900, "error"), { t: 900, k: "error", code: 1001, from: "shaka" }, { t: 3000, k: "report" });
  assert.equal(story.headline, "The video never started");
  assert.match(story.detail, /the playlist failed on the server \(503\)/);
});

test("loading after a jump is not a freeze", () => {
  const story = tell(state(0, "playing"), readings(500, 4000, 0), { t: 4100, k: "seek", to: 60 }, state(4200, "buffering"), state(6000, "playing"), readings(6500, 9000, 60));
  assert.deepEqual(sights(story), ["playing", "jumping", "playing"]);
  assert.equal(story.headline, "The video didn’t freeze");
  assert.equal(story.trouble, false);
});

test("slow internet: nothing failed, and it carried on", () => {
  const story = tell(state(0, "playing"), readings(500, 5000, 0, 1, 0.3), state(5100, "buffering"), readings(5500, 8000, 5, 0, 0.1), state(8100, "playing"), readings(8500, 12000, 5));
  assert.equal(story.headline, "The video froze for 3 seconds");
  assert.equal(story.detail, "Then it carried on by itself. No download had failed, but the player had used up the video it had saved ahead.");
});

test("several freezes are added up, and the longest one is shown", () => {
  const story = tell(state(0, "playing"), state(2000, "buffering"), state(3000, "playing"), state(6000, "buffering"), state(10000, "playing"), { t: 12000, k: "report" });
  assert.equal(story.headline, "The video froze 2 times");
  assert.match(story.detail, /5 seconds in total\. The longest took 4 seconds/);
  assert.equal(story.focus, 6000);
});

test("a problem that was solved before the freeze isn't blamed", () => {
  const story = tell(state(0, "playing"), readings(500, 9500, 0, 1, 0.2), net(1000, { status: 404, err: 1001 }), net(2000), state(9600, "buffering"), { t: 12000, k: "report" });
  assert.doesNotMatch(story.detail, /404/);
  assert.ok(texts(story).includes("Video piece 11 arrived, so downloads work again"));
});

test("a small setup file that arrives doesn't mean that the missing piece did", () => {
  const story = tell(state(0, "playing"), net(1000, { status: 404, err: 1001 }), net(1100, { url: "https://a.com/lo/init.mp4" }), net(1200, { url: "https://a.com/lo/10.mp4" }), net(1500, { status: 404, err: 1001 }), state(5000, "buffering"), { t: 9000, k: "report" });
  assert.equal(story.moments.find((m) => m.tone === "bad").times, 2);
  assert.ok(!texts(story).some((x) => /work again/.test(x)));
  assert.match(story.detail, /4 seconds earlier: video piece 11/);
});

test("while the page was closed, or nobody was writing, we say so", () => {
  const story = tell(state(0, "playing"), readings(500, 3000, 0), { t: 9000, k: "page", a: "reload" }, state(9100, "loading"), state(9500, "playing"), readings(10000, 12000, 0), readings(40000, 42000, 5));
  assert.deepEqual(sights(story), ["playing", "none", "loading", "playing", "none", "playing"]);
  assert.deepEqual([story.spans[1].from, story.spans[1].to], [3000, 9000]);
});

test("a long recording starts in the middle, and older errors are marked", () => {
  const story = tellStory([{ t: 10, k: "error", code: 1002, from: "shaka" }, { t: 60000, k: "start", s: "playing", res: 536 }, ...readings(60000, 63000, 60), { t: 63100, k: "report" }]);
  assert.equal(story.begin, 60000);
  assert.deepEqual(sights(story), ["playing"]);
  assert.deepEqual(story.moments.map((m) => [m.text, !!m.earlier]), [["The player gave error 1002", true], ["The viewer reported a problem", false]]);
});

test("different kinds of failure get different words", () => {
  const word = (extra) => texts(tell(state(0, "playing"), net(500, extra)))[1] ?? texts(tell(state(0, "playing"), net(500, extra)))[0];
  assert.match(word({ status: 0, err: 1002 }), /got no answer/);
  assert.match(word({ status: 0, err: 1003 }), /took too long/);
  assert.match(word({ status: 403, err: 1001 }), /was refused \(403\)/);
  assert.match(word({ status: 404, err: 1001, type: "licence" }), /^The copy protection licence/);
  assert.match(word({ status: 404, url: "x/init.mp4" }), /^A video piece wasn’t found/);
});

test("the picture position moves smoothly while playing, and stands still in a freeze", () => {
  const story = tell(missing);
  assert.equal(lookAt(story, 1250).pos, 0.75);
  assert.equal(lookAt(story, 18000).pos, lookAt(story, 20000).pos);
});

test("nothing in a strange file breaks it, and none of its text reaches our sentences", () => {
  assert.equal(tellStory([]).headline, "The video wasn’t playing yet");
  const evil = "<img src=x>";
  const fields = { type: evil, url: evil, status: evil, err: evil, s: evil, a: evil, from: evil, res: evil, code: evil, ms: evil, pos: null, buf: {}, to: [] };
  const kinds = ["start", "state", "sample", "net", "gaveup", "error", "abr", "page", "seek", "gap", "report", "drm", "__proto__", "constructor"];
  const story = tellStory([0, 1, 2].flatMap((round) => kinds.map((k, i) => ({ t: round * 100 + i, k, ...fields }))));
  assert.doesNotMatch(JSON.stringify([story.headline, story.detail, story.moments]), /<img/);
  assert.ok(story.spans.length > 0);
});

test("a huge file stays quick and short", () => {
  const story = tellStory(Array.from({ length: 50_000 }, (_, i) => (i % 2 ? state(i, i % 4 === 1 ? "playing" : "buffering") : net(i, { status: i % 4 ? 404 : 200 }))));
  assert.equal(story.moments.length, 300);
});

test("a player that says it is playing, while nothing moves, isn't believed", () => {
  // Without a licence, Shaka says "playing" and nudges the film by 0.1 seconds now and then.
  const nudged = [];
  for (let t = 1000; t <= 9000; t += 500) nudged.push(sample(t, Math.floor(t / 1000) / 10, 9));
  const never = tell(state(0, "loading"), state(600, "playing"), nudged);
  assert.deepEqual(sights(never), ["loading"]);
  assert.equal(never.headline, "The video never started");
  assert.equal(lookAt(never, 5000).picture, false);

  // A TV whose decoder hangs says nothing at all.
  const hung = tell(state(0, "playing"), readings(500, 6000, 0), readings(6500, 12000, 5.5, 0, 9), readings(12500, 15000, 5.5));
  assert.deepEqual(sights(hung), ["playing", "frozen", "playing"]);
});

test("slow motion is still playing", () => {
  assert.deepEqual(sights(tell(state(0, "playing"), readings(500, 9000, 0, 0.25))), ["playing"]);
});

test("the browser pauses by itself after an error, which isn't the viewer's choice", () => {
  const story = tell(state(0, "playing"), readings(500, 5000, 0), state(5100, "error"), { t: 5100, k: "error", code: 2, from: "video" }, state(5102, "paused"), { t: 9000, k: "report" });
  assert.deepEqual(sights(story), ["playing", "error"]);
  assert.equal(lookAt(story, 8000).picture, true);
});

test("a real pause, a while after an error, is a pause", () => {
  const story = tell(state(0, "playing"), readings(500, 5000, 0), state(5100, "error"), readings(5500, 8000, 5), state(8100, "paused"), { t: 9000, k: "report" });
  assert.deepEqual(sights(story), ["playing", "paused"]);
});
