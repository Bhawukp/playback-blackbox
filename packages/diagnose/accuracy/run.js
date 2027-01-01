/* How often is the cause right? This breaks real films on a real server, makes real reports, and compares each answer
   with what was really broken.

     npm run accuracy                      one round of every case with the practice films, about a minute
     npm run accuracy -- 2 slow,hls.js     two rounds of some cases, or of one player
     npm run accuracy -- 10 final          ten rounds with the other two films, saved in results.json

   Needs ffmpeg and Google Chrome. The expected answers below were written down before the first run.
   Keep the computer awake. GitHub can also run it: Actions, Measure, Run workflow. */
import { once } from "node:events";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { diagnose, tellStory } from "diagnose";
import { readReport, VERSION } from "./package.js";
import { FILMS as ALL, LOW, PLAIN, prepare } from "./films.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const films = `${root}/.films`;
const rounds = Number(process.argv[2] ?? 1);
const final = process.argv.includes("final");
const only = process.argv
  .slice(3)
  .find((word) => word !== "final")
  ?.split(",");
const chosen = ({ id, as = [] }) => !only || only.includes(id) || only.some((word) => as.includes(word));
const FILMS = final ? ALL.final : ALL.practice;
const AT_ONCE = 4; // more would make a laptop slow, and then the films stutter for the wrong reason

/* fault: what the server or the connection does. right: the only answer that counts as right. null means: no problem. */
const CASES = [
  { id: "missing", name: "Pieces are missing (404)", right: "server" },
  { id: "refused", name: "Pieces are refused (403)", right: "server" },
  { id: "failing", name: "The server fails (500 or 503)", right: "server" },
  { id: "damaged", name: "Pieces arrive damaged", right: "server" },
  { id: "slow", name: "The internet is too slow", right: "slow" },
  { id: "offline", name: "The device goes offline", right: "connection" },
  { id: "cut", name: "Wi-Fi stays, but the internet behind it is gone", right: "connection" },
  { id: "stale", name: "A live channel gets stuck", right: "stale", as: ["live"] },
  { id: "licence", name: "The copy protection licence fails", right: "licence", as: ["locked"], first: true },
  { id: "slow", name: "Plain <video>: the internet is too slow", right: "slow", as: ["plain"] },
  { id: "cut", name: "Plain <video>: the internet is gone", right: "connection", as: ["plain"] },
  { id: "healthy", name: "Nothing is wrong, and the viewer jumps, pauses or just watches", right: null, as: ["hls", "dash", "live", "locked", "plain"] },
  { id: "hiccup", name: "One download fails, and the second try works", right: null },
  { id: "missing", name: "hls.js: pieces are missing (404)", right: "server", as: ["hls.js"] },
  { id: "refused", name: "hls.js: pieces are refused (403)", right: "server", as: ["hls.js"] },
  { id: "failing", name: "hls.js: the server fails (500 or 503)", right: "server", as: ["hls.js"] },
  { id: "damaged", name: "hls.js: pieces arrive damaged", right: "server", as: ["hls.js"] },
  { id: "slow", name: "hls.js: the internet is too slow", right: "slow", as: ["hls.js"] },
  { id: "offline", name: "hls.js: the device goes offline", right: "connection", as: ["hls.js"] },
  { id: "cut", name: "hls.js: the internet behind the Wi-Fi is gone", right: "connection", as: ["hls.js"] },
  { id: "stale", name: "hls.js: a live channel gets stuck", right: "stale", as: ["hls.js live"] },
  { id: "healthy", name: "hls.js: nothing is wrong", right: null, as: ["hls.js", "hls.js live"] },
  { id: "hiccup", name: "hls.js: one download fails, and the second try works", right: null, as: ["hls.js"] },
];

/* The same rounds give the same choices every time. */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- The server, which breaks things on purpose ----

const runs = new Map(); // what is broken, for each running test
const FILES = {
  "/shaka.js": `${root}/node_modules/shaka-player/dist/shaka-player.compiled.js`,
  "/hls.js": `${root}/node_modules/hls.js/dist/hls.min.js`,
  "/blackbox.js": `${root}/packages/recorder/dist/legacy.js`,
};
const TYPES = { js: "text/javascript", mpd: "application/dash+xml", m3u8: "application/vnd.apple.mpegurl", mp4: "video/mp4" };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const server = createServer(async (request, response) => {
  try {
    await answer(request, response);
  } catch {
    response.destroy();
  }
});

async function answer(request, response) {
  const { pathname } = new URL(request.url, "http://localhost");
  const end = (status, body, type = "text/plain") => response.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(body);
  if (pathname === "/")
    return end(
      200,
      "<!doctype html><title>Accuracy</title><video muted playsinline width=640 height=360></video><script src=/shaka.js></script><script src=/hls.js></script><script src=/blackbox.js></script>",
      "text/html",
    );
  if (FILES[pathname]) return end(200, await readFile(FILES[pathname]), TYPES.js);

  const [, id, film, ...rest] = pathname.split("/");
  const run = runs.get(id);
  const name = rest.join("/");
  if (!run || !FILMS[film] || name.includes("..")) return end(404, "Not found");
  const { fault } = run;
  const piece = /^\d\/\d+\.mp4$/.test(name);
  if (fault === "cut") return request.socket.destroy();
  if (name === "licence") {
    if (fault === "licence") return run.licence === "garbage" ? end(200, "<p>Please log in</p>", "text/html") : end(run.licence, "No");
    return end(
      200,
      JSON.stringify({ keys: [{ kty: "oct", kid: "ABEiM0RVZneImaq7zN3u_w", k: "Dw4NDAsKCQgHBgUEAwIBAA" }], type: "temporary" }),
      "application/json",
    );
  }
  if (piece && fault === "missing") return end(404, "Not found");
  if (piece && fault === "refused") return end(403, "No");
  if (piece && fault === "failing") return end(run.status, "Sorry");
  if (piece && fault === "hiccup") {
    run.fault = null;
    return end(503, "Sorry");
  }
  const live = /^live\/(.+)$/.exec(name);
  if (live?.[1].startsWith("media_")) return end(200, await liveList(run, film, live[1]), TYPES.m3u8);
  await hand(request, response, `${films}/${film}/${live?.[1] ?? name}`, run, piece);
}

/* The channel is the film with a moving window of pieces. When it is stuck, its clock stands still. */
async function liveList(run, film, name) {
  const { piece } = FILMS[film];
  const last = 7 + Math.floor(((run.fault === "stale" ? run.since : Date.now()) - run.started) / 1000 / piece);
  const lines = (await readFile(`${films}/${film}/${name}`, "utf8")).split("\n");
  const list = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    `#EXT-X-TARGETDURATION:${piece}`,
    `#EXT-X-MEDIA-SEQUENCE:${last - 6}`,
    lines.find((l) => l.startsWith("#EXT-X-MAP")),
  ];
  for (let n = last - 6; n <= last; n++) {
    const at = lines.findIndex((l) => l.endsWith(`/${n}.mp4`));
    list.push(
      lines.slice(0, at).findLast((l) => l.startsWith("#EXTINF")),
      `#EXT-X-PROGRAM-DATE-TIME:${new Date(run.started + (n - 7) * piece * 1000).toISOString()}`,
      lines[at],
    );
  }
  return list.join("\n") + "\n";
}

/* Hands over a file, whole or in part. Everything of one viewer shares one connection with one speed. */
async function hand(request, response, path, run, piece) {
  const size = (await stat(path)).size;
  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? "");
  const from = range ? Number(range[1]) : 0;
  const to = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  response.writeHead(range ? 206 : 200, {
    "content-type": TYPES[path.split(".").pop()],
    "content-length": to - from + 1,
    "accept-ranges": "bytes",
    "cache-control": "no-store",
    ...(range && { "content-range": `bytes ${from}-${to}/${size}` }),
  });
  for await (const chunk of createReadStream(path, { start: from, end: to, highWaterMark: 2048 })) {
    if (response.destroyed) return;
    if (run.fault === "cut") return response.destroy();
    if (run.fault === "damaged" && piece) chunk.fill(0x2a);
    const speed = run.fault === "slow" ? run.speed : run.normal;
    if (speed) {
      run.next = Math.max(Date.now(), run.next) + (chunk.length * 8000) / speed;
      await sleep(Math.max(0, run.next - Date.now()));
    }
    if (!response.write(chunk)) await Promise.race([once(response, "drain"), once(response, "close")]);
  }
  response.end();
}

// ---- One test: watch, break, freeze, report, and read the answer ----

async function test(browser, port, { id: fault, right, as = ["hls", "dash"], first }, round, seed) {
  const random = dice(seed);
  const between = (a, b) => a + random() * (b - a);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const film = Object.keys(FILMS)[round % 2];
  const how = as[(round >> (as.length === 2 ? 1 : 0)) % as.length];
  const id = `${process.pid}-${seed}`;
  const run = {
    started: Date.now(),
    next: 0,
    fault: first ? fault : null,
    licence: pick([403, 401, 500, "garbage"]),
    status: pick([500, 503]),
    // Too slow even for the lowest quality, but not so slow that nothing arrives
    speed: between(0.25, 0.7) * (how === "plain" ? PLAIN : LOW),
    // A single file would otherwise be complete before it can break.
    normal: how === "plain" ? PLAIN * 1.6 : 0,
  };
  runs.set(id, run);
  const context = await browser.newContext({ acceptDownloads: true });
  const result = { fault, film, how, round };
  try {
    const page = await context.newPage();
    await page.goto(`http://localhost:${port}/`);
    await page.evaluate(
      async ({ base, how, ahead }) => {
        const video = document.querySelector("video");
        let player = video;
        const hls = how.startsWith("hls.js");
        if (hls) {
          player = new Hls({ maxBufferLength: ahead, maxMaxBufferLength: ahead });
          player.attachMedia(video);
        } else if (how !== "plain") {
          shaka.polyfill.installAll();
          player = new shaka.Player();
          await player.attach(video);
          player.configure({ streaming: { bufferingGoal: ahead } });
          if (how === "locked") player.configure({ drm: { servers: { "org.w3.clearkey": `${base}/licence` } } });
        }
        window.box = PlaybackBlackbox.createBlackbox();
        box.attach(player);
        // The truth, without any help from Black Box: has the picture stood still for two seconds, not started in eight, or ended far too early?
        window.truth = { frozen: false, started: false, error: false };
        let last = 0;
        let moved = performance.now();
        setInterval(() => {
          if (video.currentTime !== last || video.paused) moved = performance.now();
          if (video.currentTime > 0.1) truth.started = true;
          last = video.currentTime;
          if (performance.now() - moved > (truth.started ? 2000 : 8000) || video.error || (video.ended && video.currentTime < 170)) truth.frozen = true;
        }, 100);
        if (hls) player.on("hlsError", (_, { fatal, details }) => fatal && (truth.error = details));
        else if (how !== "plain") player.addEventListener("error", (event) => (truth.error = event.detail.code));
        const address = { hls: "master.m3u8", live: "live/master.m3u8", dash: "main.mpd", locked: "locked.mpd", plain: "film.mp4", "hls.js": "master.m3u8", "hls.js live": "live/master.m3u8" }[how];
        if (hls) player.loadSource(`${base}/${address}`);
        else if (how === "plain") video.src = `${base}/${address}`;
        else player.load(`${base}/${address}`).catch((error) => (truth.error = error.code));
        video.play().catch(() => {});
      },
      { base: `/${id}/${film}`, how, ahead: pick([6, 10, 20]) },
    );
    if (!first) {
      const started = await page.waitForFunction(() => truth.started, null, { timeout: 15_000 }).catch(() => null);
      if (!started) return { ...result, void: `it never started ${JSON.stringify(await look(page))}` };
      await sleep(between(2500, 8000));
      if (await page.evaluate(() => truth.frozen)) return { ...result, void: "it froze before anything was broken" };
      run.since = Date.now();
      if (fault === "offline") await context.setOffline(true);
      else if (fault !== "healthy") run.fault = fault;
    }
    if (right) {
      const froze = await page.waitForFunction(() => truth.frozen, null, { timeout: 60_000 }).catch(() => null);
      if (!froze) {
        return { ...result, void: `it never froze ${JSON.stringify(await look(page))}` };
      }
      await sleep(between(500, 7000)); // some viewers report at once, and some wait
    } else {
      const habit = pick(["watch", "jump", "pause"]);
      result.habit = habit;
      await page.evaluate((habit) => {
        const video = document.querySelector("video");
        if (habit === "jump") video.currentTime += video.duration < 1000 ? 40 : -4;
        if (habit === "pause") video.pause();
      }, habit);
      await sleep(3000);
      await page.evaluate(() => document.querySelector("video").play());
      await sleep(between(4000, 12_000));
      if (fault === "hiccup" && run.fault) return { ...result, void: "no piece was needed" };
      if (await page.evaluate(() => truth.frozen)) return { ...result, void: "it froze although nothing was broken" };
    }
    const saved = page.waitForEvent("download");
    await page.evaluate(() => box.report());
    const bytes = await readFile(await (await saved).path());
    const { notes } = await readReport(new Blob([bytes]));
    const story = tellStory(notes);
    const { cause, others } = diagnose(notes, story);
    result.said = cause?.id ?? (story.trouble ? "unknown" : null);
    result.because = cause?.because ?? story.headline;
    if (others.length) result.others = others.map((o) => o.id);
    result.ok = result.said === right;
    if (!result.ok) {
      await mkdir(`${films}/wrong`, { recursive: true });
      await writeFile(`${films}/wrong/${fault}-${how}-${round}.blackbox`, bytes);
    }
    return result;
  } catch (error) {
    return { ...result, void: error.message.split("\n")[0] };
  } finally {
    await context.close();
    runs.delete(id);
  }
}

/** What the page itself saw, for a run that can't be counted. */
const look = (page) =>
  page.evaluate(() => {
    const { currentTime, paused, readyState, error, buffered } = document.querySelector("video");
    return { ...truth, currentTime, paused, readyState, error: truth.error || error?.message, from: buffered.length ? buffered.start(0) : null };
  });

// ---- All of them ----

await prepare(films, FILMS);
server.listen(0);
await once(server, "listening");
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const jobs = [];
for (let round = 0; round < rounds; round++) CASES.forEach((c, i) => chosen(c) && jobs.push({ c, round, seed: 1000 * (i + 1) + round }));
const results = CASES.map(() => []);
const began = Date.now();
let done = 0;
const total = jobs.length;
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let job; (job = jobs.shift());) {
      const result = await test(browser, server.address().port, job.c, job.round, job.seed);
      results[CASES.indexOf(job.c)].push(result);
      console.log(
        `${++done}/${total} ${result.void ? "VOID " : result.ok ? "right" : "WRONG"} ${job.c.id} ${result.film} ${result.how}: ${result.void ?? result.because}`,
      );
    }
  }),
);
await browser.close();
server.close();
server.closeAllConnections();

const rows = CASES.map((c, i) => {
  const counted = results[i].filter((r) => !r.void);
  return {
    what: c.name,
    runs: counted.length,
    right: counted.filter((r) => r.ok).length,
    "don't know": counted.filter((r) => !r.ok && r.said === "unknown").length,
    wrong: counted.filter((r) => !r.ok && r.said !== "unknown").length,
    void: results[i].length - counted.length,
  };
}).filter((row) => row.runs + row.void);
console.table(rows);
console.log(`${Math.round((Date.now() - began) / 1000)} s`);
if (final && !only) {
  const chrome = browser.version();
  await writeFile(
    `${here}/results.json`,
    JSON.stringify(
      {
        date: new Date().toISOString().slice(0, 10),
        package: VERSION,
        chrome,
        films: Object.values(FILMS).map((f) => f.from),
        rows,
        runs: results.flat().sort((a, b) => a.round - b.round),
      },
      null,
      1,
    ) + "\n",
  );
}
