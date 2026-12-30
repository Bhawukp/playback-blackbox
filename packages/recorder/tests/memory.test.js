import assert from "node:assert/strict";
import test from "node:test";
import { Memory } from "../src/memory.ts";

const read = (memory) => memory.read().map((text) => JSON.parse(text));

test("notes older than the limit are dropped, oldest first", () => {
  const memory = new Memory(1000);
  for (const t of [0, 400, 900, 1300, 1900]) memory.add({ t, k: "sample" });
  assert.deepEqual(read(memory).map((n) => n.t), [900, 1300, 1900]);
});

test("the size limit also drops the oldest notes, but never the newest one", () => {
  const memory = new Memory(1e9, 200);
  for (let t = 0; t < 10; t++) memory.add({ t, k: "sample", pad: "x".repeat(50) });
  const left = read(memory);
  assert.ok(left.length < 4);
  assert.equal(left.at(-1).t, 9);
  memory.add({ t: 10, k: "sample", pad: "x".repeat(500) });
  assert.deepEqual(read(memory).map((n) => n.t), [10]);
});

test("a report says what the player was doing when its first note was written", () => {
  const memory = new Memory(1000);
  memory.add({ t: 0, k: "state", s: "playing" });
  memory.add({ t: 10, k: "abr", from: null, res: 720, br: 3e6 });
  memory.add({ t: 5000, k: "sample" });
  assert.deepEqual(read(memory), [{ t: 5000, k: "start", s: "playing", res: 720, br: 3e6 }, { t: 5000, k: "sample" }]);
});

test("old errors are kept, up to a limit", () => {
  const memory = new Memory(1000);
  for (let t = 0; t < 30; t++) memory.add({ t, k: "error", code: t });
  memory.add({ t: 9000, k: "sample" });
  const codes = read(memory).filter((n) => n.k === "error").map((n) => n.code);
  assert.equal(codes.length, 20);
  assert.equal(codes.at(-1), 29);
});

test("notes from before a reload go in front, and old ones are still dropped", () => {
  const memory = new Memory(1000);
  memory.add({ t: 2000, k: "page", a: "reload" });
  const line = (t) => ({ t, k: "sample", text: JSON.stringify({ t, k: "sample" }) });
  memory.restore([line(500), line(1500)]);
  assert.deepEqual(read(memory).map((n) => n.t), [1500, 2000]);
});
