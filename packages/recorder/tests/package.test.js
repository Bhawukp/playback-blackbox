// These tests guard the promises we make to people who install the package.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { FORMAT_VERSION, VERSION } from "playback-blackbox";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const pkg = JSON.parse(await read("package.json"));

test("it can be imported by its public name", () => {
  assert.equal(VERSION, pkg.version);
  assert.equal(FORMAT_VERSION, 1);
});

test("it installs nothing else, and never asks for a player", () => {
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) assert.equal(pkg[field], undefined, field);
});

test("the shipped file is complete: it imports nothing", async () => {
  assert.doesNotMatch(await read("dist/index.js"), /\bimport\b|\brequire\(/);
});

test("the shipped files contain no server address", async () => {
  for (const file of ["dist/index.js", "dist/legacy.js"]) assert.doesNotMatch(await read(file), /https?:\/\//, file);
});

test("the old-browser file works from a script tag and adds one global", async () => {
  const page = {};
  vm.runInNewContext(await read("dist/legacy.js"), page);
  assert.deepEqual(Object.keys(page), ["PlaybackBlackbox"]);
  assert.equal(page.PlaybackBlackbox.VERSION, pkg.version);
});
