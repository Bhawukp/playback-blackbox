import { record, diagnose, isFreeze } from "./blackbox.js";

const $ = (i) => document.getElementById(i);
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });
const mm = (t) => Math.floor(t / 60000) + ":" + String(Math.floor(t / 1000) % 60).padStart(2, "0");
const copy = async (b, text) => {
  const was = (b.dataset.t ??= b.textContent);
  try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Copy was blocked"; }
  setTimeout(() => (b.textContent = was), 1800);
};

/* ---- install tabs (independent of the demo) ---- */
const top = 'import { createBlackbox } from "playback-blackbox";\n';
const make = `
const box = createBlackbox({
  server: "https://blackbox.your-site.com",
  key: "YOUR_PROJECT_KEY",
});
`;
const CODE = {
  "Shaka Player": ["Keep your own Shaka code. Pass your player to Black Box in one line.", '// Your code, unchanged\nimport shaka from "shaka-player";\nconst player = new shaka.Player();\nawait player.attach(video);\n\n// Add this\n' + top + make + "box.attach(player);"],
  "hls.js": ["Keep your own hls.js code. Pass your Hls object to Black Box in one line.", '// Your code, unchanged\nimport Hls from "hls.js";\nconst hls = new Hls();\nhls.attachMedia(video);\n\n// Add this\n' + top + make + "box.attach(hls);"],
  "<video> tag": ["No player library? Pass the video element itself.", '// Your code, unchanged\nconst video = document.querySelector("video");\n\n// Add this\n' + top + make + "box.attach(video);"],
  React: ["Attach it when the component appears. It detaches when the component goes away.", 'import { useEffect, useRef } from "react";\n' + top + make + `
export function Player({ src }) {
  const ref = useRef(null);

  useEffect(() => box.attach(ref.current), []);

  return (
    <>
      <video ref={ref} src={src} controls />
      <button onClick={() => box.report()}>Report a problem</button>
    </>
  );
}`],
};
const tabs = Object.keys(CODE).map((name) => { const b = el("button", name); b.setAttribute("role", "tab"); b.onclick = () => tab(name); return b; });
function tab(name) {
  for (const b of tabs) { const on = b.textContent === name; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }
  $("t2").textContent = CODE[name][0]; $("c2").textContent = CODE[name][1];
  $("c3").textContent = name === "React" ? "// Already in the component above:\n<button onClick={() => box.report()}>Report a problem</button>" : "reportButton.onclick = () => box.report();";
}
$("tabs").append(...tabs); tab("Shaka Player");
$("tabs").onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const n = tabs[(tabs.indexOf(document.activeElement) + d + tabs.length) % tabs.length]; n.focus(); n.click(); };
for (const b of document.querySelectorAll("[data-copy]")) b.onclick = () => copy(b, b.previousElementSibling.textContent);

/* ---- demo ---- */
const START = 6; // skips the film’s title card
const v = $("v"), shaka = window.shaka, SPIN = '<i class="spin"></i>';
let net, player, box, mode = "idle", R = null, now = 0, timer = 0, run = 0, frozen = false;
const osd = (h) => { if ($("osd").innerHTML !== h) $("osd").innerHTML = h; };
const guide = (t, p) => { $("gt").textContent = t; $("gp").textContent = p; };
const step = (n) => [...$("track").children].forEach((li, i) => { li.className = i < n ? "done" : i === n ? "on" : ""; i === n ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current"); });

const NAME = { video: "Video", audio: "Sound", playlist: "Playlist" };
function note(e, all) {
  const n = e.url?.match(/(\d+)\.mp4$/)?.[1], what = `${NAME[e.type] ?? "File"}${n ? " piece " + n : e.url?.includes("init") ? " setup file" : ""}`;
  if (e.k === "net") return e.status === 200 ? [`${what} arrived`] : [`${what} ${e.status === 404 ? "not found (404)" : e.status ? "failed (" + e.status + ")" : "got no answer"}`, 1];
  if (e.k === "gaveup") return [`Stopped trying ${what.toLowerCase()}`, 1];
  if (e.k === "state") return e.s === "buffering" ? (isFreeze(all, e) ? ["Picture froze", 1] : ["Loading after a jump"]) : [e.s === "playing" ? "Video is playing" : "Player started"];
  if (e.k === "abr") return [e.from ? `Quality changed, ${e.from}p to ${e.to}p` : `Quality is ${e.to}p`];
  if (e.k === "error") return [`Player error ${e.code}`, 1];
  if (e.k === "mark") return [e.name];
  return null;
}
function onEvent(e) {
  if (mode !== "live") return;
  const all = box?.events ?? [e], n = note(e, all);
  $("rs").textContent = `${all.length} notes`;
  if (n) { const li = el("li", "", n[1] ? "bad" : ""); li.append(el("time", mm(e.t)), el("span", n[0])); $("lines").append(li); if ($("lines").children.length > 9) $("lines").firstChild.remove(); }
  if (e.k === "sample") { $("n1").textContent = e.buf.toFixed(1) + " s"; draw($("w1"), all, Math.max(0, e.t - 30000), Math.max(30000, e.t), e.t); }
  if (!box || e.k !== "state") return;
  if (e.s === "playing" && !frozen) osd("");
  if (e.s === "buffering" && !frozen) {
    if (net.fault && isFreeze(all, e)) {
      frozen = true; step(2);
      osd(SPIN + '<span>Still loading</span><button class="bl" data-report>Report a problem</button>');
      guide("The video froze. Now report it", "Press “Report a problem” on the video, like a viewer would.");
    } else osd(SPIN);
  }
}
async function start() {
  const id = ++run;
  mode = "live"; frozen = false; net.fault = null; R = null; box?.stop(); box = null; pause(); step(0);
  $("live").hidden = $("faults").hidden = false; $("rep").hidden = $("after").hidden = true; $("lines").textContent = $("clock").textContent = "";
  $("rt").textContent = "Black Box, taking notes"; osd(SPIN); guide("Loading the video", "One moment.");
  for (const b of $("faults").children) b.disabled = true;
  await player?.destroy();
  player = new shaka.Player(); await player.attach(v);
  player.configure({ streaming: { bufferingGoal: 8, rebufferingGoal: 1, bufferBehind: 60, retryParameters: { maxAttempts: 4, baseDelay: 500, backoffFactor: 1.6, fuzzFactor: 0 } }, abr: { useNetworkInformation: false, defaultBandwidthEstimate: 3e6 } });
  box = record({ player, onEvent });
  await player.load("list://demo/main.m3u8", START, "application/x-mpegurl");
  if (id !== run) return;
  await v.play().catch(() => osd('<button class="bl" data-play>Play the video</button>'));
  guide("The video is playing. Break it", "Choose a problem that happens to real viewers.");
  step(1); for (const b of $("faults").children) b.disabled = false;
}
const MSG = {
  missing: ["You deleted a piece", "The picture still plays, because a few seconds were saved ahead. Watch that number fall."],
  slow: ["The internet is now very slow", "New pieces take too long to arrive. Watch the saved seconds fall."],
  offline: ["The internet is gone", "The picture still plays what was saved ahead. Watch that number fall."],
};
$("faults").onclick = (e) => { const f = e.target.closest("[data-f]")?.dataset.f; if (!f || net.fault) return; net.fault = f; $("faults").hidden = true; guide(...MSG[f]); };
$("osd").onclick = (e) => {
  if (e.target.closest("[data-play]")) v.play().then(() => osd(""));
  if (e.target.closest("[data-report]")) { box.mark("Viewer pressed “Report a problem”"); finish(); }
};
v.onended = () => { if (mode === "live") { box.mark("Video started again"); v.currentTime = START; v.play(); } };

/* The report is built only from the notes. It isn't told which fault was chosen. */
function finish() {
  mode = "report"; box.stop(); v.pause(); step(3);
  const ev = box.events, d = diagnose(ev), S = ev.filter((e) => e.k === "sample"), end = ev.at(-1).t, begin = Math.max(ev[0].t, end - 60000);
  const C = [[Math.max(begin, ev.find((e) => e.k === "state" && e.s === "playing")?.t ?? 0), "Playing normally"]];
  if (d.first) C.push([d.first.t, note(d.first, ev)[0], 1]);
  const low = ev.find((e) => e.k === "abr" && e.from && e.to < e.from && e.t > begin); if (low) C.push([low.t, "Player tried a lower quality"]);
  const err = ev.find((e) => e.k === "error"); if (err) C.push([err.t, `Player gave up (error ${err.code})`, 1]);
  if (d.freeze) C.push([d.freeze.t, "Picture froze", 1]);
  C.push([end, "Viewer reported it"]); C.sort((a, b) => a[0] - b[0]);
  R = { ev, d, S, C, begin, end };
  $("live").hidden = $("faults").hidden = true; $("rep").hidden = $("after").hidden = false;
  $("rt").textContent = "The report you receive"; $("rs").textContent = "";
  guide("Now you’re the developer", "The report shows the cause. Pick a moment in it, or play it back, to see what the viewer saw.");
  $("title").textContent = d.title; $("why").textContent = d.why; $("fix").textContent = d.fix; $("cnt").textContent = ev.length; $("raw").textContent = ndjson();
  $("moments").replaceChildren(...C.map((c) => { const b = el("button"); b.append(el("time", mm(c[0])), el("span", c[1])); b.onclick = () => { pause(); seek(c[0]); }; return b; }));
  $("checks").replaceChildren(...d.checks.map((c) => { const li = el("li"); li.innerHTML = `<svg viewBox="0 0 20 20" role="img" aria-label="${c.ok ? "Fine" : "Problem"}"><path d="${c.ok ? "M3 10l5 5L17 5" : "M4 4l12 12M16 4L4 16"}" fill="none" stroke="var(--${c.ok ? "ok" : "red"})" stroke-width="2.8"/></svg>`; li.append(el("span", c.text)); return li; }));
  Object.assign($("pos"), { min: begin, max: end, step: 100 });
  seek(d.freeze?.t ?? end);
  $("title").focus({ preventScroll: true });
  (innerWidth < 861 ? $("right") : $("track")).scrollIntoView({ block: "start" });
}
const ndjson = () => R.ev.map((e) => JSON.stringify(e)).join("\n");
function seek(t) {
  now = Math.max(R.begin, Math.min(R.end, t));
  const s = R.S.findLast((x) => x.t <= now) ?? R.S[0], i = Math.max(0, R.C.findLastIndex((c) => c[0] <= now)), fz = R.d.freeze && now >= R.d.freeze.t;
  osd(fz ? SPIN + "Still loading" : ""); $("clock").textContent = "Replay " + mm(now);
  if (s && Math.abs(v.currentTime - s.pos) > 0.3) v.currentTime = s.pos;
  $("pos").value = now; $("pos").setAttribute("aria-valuetext", `${mm(now)}, ${R.C[i][1]}`);
  [...$("moments").children].forEach((b, j) => (j === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
  draw($("w2"), R.ev, R.begin, R.end, now, true);
}
function pause() { clearInterval(timer); timer = 0; $("play").textContent = "Play it back"; }
$("play").onclick = () => { if (timer) return pause(); if (now >= R.end || (R.d.freeze && now >= R.d.freeze.t)) seek(R.begin); $("play").textContent = "Pause"; timer = setInterval(() => (now >= R.end ? pause() : seek(now + 200)), 100); };
$("pos").oninput = (e) => { pause(); seek(+e.target.value); };
$("again").onclick = () => { start().catch(broken); $("track").scrollIntoView({ block: "start" }); };
$("json").onclick = (e) => copy(e.currentTarget, ndjson());
$("ticket").onclick = (e) => copy(e.currentTarget, `**${R.d.title}**\n${R.d.why}\n\nWhat happened\n${R.C.map((c) => `- ${mm(c[0])} ${c[1]}`).join("\n")}\n\nHow we know\n${R.d.checks.map((c) => `- ${c.ok ? "OK" : "PROBLEM"}: ${c.text}`).join("\n")}\n\nFix: ${R.d.fix}\nBrowser: ${navigator.userAgent}`);

/* Saved seconds over time. Red lines are failed requests; the red floor is the freeze. */
function draw(svg, ev, a, b, at, replay) {
  const W = svg.clientWidth, H = svg.clientHeight, base = H - 20; if (!W) return;
  const X = (t) => ((t - a) / (b - a)) * W, Y = (x) => base - (Math.min(x, 11) / 11) * (base - 6);
  const p = ev.filter((e) => e.k === "sample" && e.t >= a).map((e) => [X(e.t), Y(e.buf)]); if (!p.length) return;
  if (replay) p.push([W, p.at(-1)[1]]);
  const area = `M${p[0][0].toFixed(1)} ${base}L${p.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L")}L${p.at(-1)[0].toFixed(1)} ${base}Z`, fz = ev.findLast((e) => isFreeze(ev, e)), x = Math.max(8, Math.min(W - 8, X(at)));
  let o = `<path d="M0 ${base}H${W}" stroke="#3b6e76" stroke-width="2"/><path d="${area}" fill="#a5ecf2"/>`;
  for (const e of ev) if (e.k === "net" && e.status !== 200 && e.t >= a) o += `<path d="M${X(e.t).toFixed(1)} 4V${base}" stroke="#ff5486" stroke-width="2"/>`;
  if (fz) o += `<path d="M${X(fz.t)} ${base - 1}H${replay ? W : X(at)}" stroke="#ff5486" stroke-width="6"/>`;
  for (let t = Math.ceil(a / 10000) * 10000; X(t) < W - 28; t += 10000) o += `<text x="${X(t)}" y="${H - 2}">${mm(t)}</text>`;
  if (replay) o += `<path d="M${x} 6V${base}" stroke="#0e2d33" stroke-width="7"/><path d="M${x} 6V${base}" stroke="#fff" stroke-width="3"/><circle cx="${x}" cy="9" r="7" fill="#fff" stroke="#0e2d33" stroke-width="3"/>`;
  svg.innerHTML = o;
}
const sized = new ResizeObserver(() => R && draw($("w2"), R.ev, R.begin, R.end, now, true)); sized.observe($("w2"));
function broken(e) { console.error(e); osd(""); guide("The demo can’t run here", "This browser couldn’t start the video. Try a recent version of Chrome or Edge."); }

/* The video loads only when the visitor gets near the demo. */
const near = new IntersectionObserver(async ([x]) => {
  if (!x.isIntersecting) return;
  near.disconnect();
  try {
    shaka.polyfill.installAll();
    if (!shaka.Player.isBrowserSupported()) throw new Error("unsupported");
    ({ net } = await import("./faults.js"));
    await start();
  } catch (e) { broken(e); }
}, { rootMargin: "300px" });
near.observe($("demo"));
