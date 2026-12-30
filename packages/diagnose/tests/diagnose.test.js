import assert from "node:assert/strict";
import test from "node:test";
import { diagnose } from "diagnose";

const finding = { id: "x", title: "X", why: "", fix: "", checks: [] };

test("no matching rule means we don't know, not an error", () => {
  assert.deepEqual(diagnose([]), []);
  assert.deepEqual(diagnose([{ t: 0, k: "state" }], [() => null]), []);
});

test("every rule that matches is returned, in order", () => {
  const notes = [{ t: 0, k: "error" }];
  const found = diagnose(notes, [() => null, (n) => (n[0].k === "error" ? finding : null)]);
  assert.deepEqual(found, [finding]);
});
