import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { parseReport, readReport } from "../src/format.ts";

const header = { v: 1, id: "a", startedAt: "2026-12-30T10:00:00.000Z", sdk: "0.1.0", player: { name: "shaka" }, device: {}, trigger: { type: "report", t: 900 } };
const file = (...lines) => lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n");

test("a good report has no problems, packed or not", async () => {
  const text = file(header, { t: 0, k: "state", s: "playing" }, { t: 5, k: "something-new" });
  for (const data of [text, gzipSync(text)]) {
    const report = await readReport(new Blob([data]));
    assert.equal(report.notes.length, 2);
    assert.deepEqual(report.problems, []);
  }
});

test("damaged lines are skipped and explained", () => {
  const report = parseReport(file(header, "{oops", { t: -1, k: "x" }, { t: 1, k: "net", type: "video" }, { t: 2, k: "seek", to: 4 }));
  assert.deepEqual(report.notes.map((n) => n.k), ["seek"]);
  assert.deepEqual(report.problems, ["Line 2 isn't a note.", "Line 3 isn't a note.", 'Line 4 (net) has no valid "url".']);
});

test("notes come back in time order", () => {
  assert.deepEqual(parseReport(file(header, { t: 9, k: "a" }, { t: 1, k: "b" })).notes.map((n) => n.t), [1, 9]);
});

test("other files get a clear answer", async () => {
  await assert.rejects(readReport(new Blob(["hello"])), /isn't a Black Box report/);
  await assert.rejects(readReport(new Blob([new Uint8Array([0x1f, 0x8b, 1, 2, 3])])), /isn't a Black Box report/);
  assert.throws(() => parseReport(file({ ...header, v: 2 })), /newer version/);
  assert.throws(() => parseReport(file({ ...header, trigger: null })), /damaged/);
});

test("a small file that unpacks into a huge one is refused", async () => {
  const bomb = gzipSync(Buffer.alloc(40_000_000, 32));
  assert.ok(bomb.length < 100_000);
  await assert.rejects(readReport(new Blob([bomb])), /too big/);
});

test("impossible numbers are refused, because a page would draw them", () => {
  const lines = ['{"t":1e999,"k":"x"}', '{"t":1e300,"k":"x"}', '{"t":1,"k":"sample","pos":1e999,"buf":1}'];
  assert.deepEqual(parseReport(file(header, ...lines)).notes, []);
  assert.throws(() => parseReport(file({ ...header, trigger: { type: "report", t: 1e300 } })), /damaged/);
});

test("a report with far too many lines is cut short", () => {
  const { notes, problems } = parseReport(file(header, ...Array(60_000).fill('{"t":1,"k":"x"}')));
  assert.equal(notes.length, 50_000);
  assert.match(problems[0], /more than 50000 lines/);
});
