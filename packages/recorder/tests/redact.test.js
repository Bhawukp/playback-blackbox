import assert from "node:assert/strict";
import test from "node:test";
import { cleanText, cleanUrl } from "../src/redact.ts";

const cases = [
  ["the query and fragment go", "https://cdn.com/a/main.m3u8?token=abc#x", "https://cdn.com/a/main.m3u8"],
  ["names and passwords go", "https://me:pass@cdn.com/a.mp4", "https://cdn.com/a.mp4"],
  ["an @ in a path is not a password", "https://cdn.com/@me/a.mp4", "https://cdn.com/@me/a.mp4"],
  ["settings inside a path lose their value", "https://cdn.com/hdntl=exp=1700~hmac=9f8e7d/a.mp4", "https://cdn.com/hdntl=…~hmac=…/a.mp4"],
  ["long tokens keep four characters", "https://cdn.com/9f8e7d6c5b4a39281706f5e4d3c2b1a0/a.mp4", "https://cdn.com/9f8e…/a.mp4"],
  ["tokens with dashes go too", "https://cdn.com/eyJhbGciOi-JIUzI1NiIs_InR5cCI6IkpX/a.mp4", "https://cdn.com/eyJh…/a.mp4"],
  ["ordinary file names stay", "https://cdn.com/movies/spring-2019/video_1080p_5000k_00012.m4s", "https://cdn.com/movies/spring-2019/video_1080p_5000k_00012.m4s"],
  ["relative addresses work", "/film/hi/3.mp4?x=1", "/film/hi/3.mp4"],
  ["embedded data is never copied", "data:video/mp4;base64,AAAA", "data:…"],
  ["blob addresses are not useful", "blob:https://a.com/123-456", "blob:…"],
];
for (const [name, from, to] of cases) test(name, () => assert.equal(cleanUrl(from), to));

test("addresses inside messages are cleaned, and long messages are cut", () => {
  assert.equal(cleanText("Failed: https://a.com/v.mp4?sig=SECRET (404)"), "Failed: https://a.com/v.mp4 (404)");
  assert.equal(cleanText("x".repeat(900)).length, 200);
});
