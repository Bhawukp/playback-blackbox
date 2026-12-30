/* Turns what is in a report into text that is safe and pleasant to show. Everything in a report is untrusted. */

/** Always gives a short, single piece of text, whatever was in the file. */
export function plain(value, most = 200) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  // Control characters, line breaks, and the invisible ones that can make text run backwards.
  const text = String(value).replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, " ").trim();
  return text.length > most ? `${text.slice(0, most)}…` : text;
}

/** 0:07 or 1:02:07 */
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60)}`;
}

const BROWSERS = [
  ["Edge", /Edg\w*\/(\d+)/],
  ["Opera", /OPR\/(\d+)/],
  ["Samsung Internet", /SamsungBrowser\/(\d+)/],
  ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
  ["Chrome", /(?:Chrome|CriOS)\/(\d+)/],
  ["Safari", /Version\/(\d+).*Safari/],
];
const SYSTEMS = [
  ["Samsung TV", /Tizen/],
  ["LG TV", /Web0S|webOS/],
  ["Android", /Android/],
  ["iPhone", /iPhone/],
  ["iPad", /iPad/],
  ["Windows", /Windows/],
  ["ChromeOS", /CrOS/],
  ["Mac", /Mac OS X/],
  ["Linux", /Linux/],
];
const CLASSES = { desktop: "Computer", mobile: "Phone or tablet", tv: "TV" };
const PLAYERS = { shaka: "Shaka Player", video: "Plain <video>", "hls.js": "hls.js" };

/** The facts about the viewer's setup, as pairs of a name and a value. */
export function setup({ player, device, startedAt, sdk }) {
  const ua = plain(device.ua, 400);
  const browser = BROWSERS.map(([name, test]) => [name, test.exec(ua)?.[1]]).find(([, version]) => version);
  const system = SYSTEMS.find(([, test]) => test.test(ua))?.[0];
  const [width, height] = Array.isArray(device.screen) ? device.screen : [];
  const known = (table, key) => (Object.hasOwn(table, key) ? table[key] : null);
  return [
    ["Player", player ? `${known(PLAYERS, player.name) ?? plain(player.name, 40)} ${plain(player.version, 20)}`.trim() : ""],
    ["Browser", [browser?.join(" "), system].filter(Boolean).join(" on ")],
    ["Device", known(CLASSES, device.class) ?? ""],
    ["Screen", Number.isFinite(width) && Number.isFinite(height) ? `${width} × ${height}` : ""],
    ["Recorded", new Date(startedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })],
    ["Black Box", plain(sdk, 20)],
  ].filter(([, value]) => value);
}

/** Inside a code span, a bug tracker makes no links, no mentions and no formatting. */
const quoted = (value, most) => `\`${plain(value, most).replaceAll("`", "'")}\``;

/** The three things a reader wants first: what broke, why, and what to do. */
export function answer(story, { cause, errors }) {
  if (cause) return { title: `${story.effect} because ${cause.because}`, why: cause.why, fix: cause.fix };
  if (!story.trouble) return { title: story.headline, why: story.detail, fix: null };
  return {
    title: story.headline,
    why: `${story.detail} We don’t know why: these notes don’t match any of the five causes that we can recognise.`,
    fix: errors.length
      ? `The error in this report is a clue. ${errors.at(-1).means} ${errors.at(-1).tryThis}`
      : "Look at “What happened” below, just before the trouble, and compare it with the logs of your server at that time. A second report from the same viewer helps too.",
  };
}

/** The report as a bug ticket, in Markdown. */
export function ticket({ header, notes }, story, diagnosis) {
  const { title, why, fix } = answer(story, diagnosis);
  const { cause, ruledOut } = diagnosis;
  const failed = [...new Set(notes.filter((n) => n.k === "net" && (n.err || n.status >= 400)).map((n) => plain(n.url, 300)))].filter(Boolean);
  return [
    `## ${title}`,
    "",
    why,
    "",
    ...(fix ? [`**${cause ? "How to fix it" : "What to try"}:** ${fix}`, ""] : []),
    ...(cause ? ["**How we know**", "", ...cause.checks.map((c) => `- ${c.ok ? "Yes" : "No"}: ${c.text}`), ""] : []),
    ...(ruledOut.length ? ["**What it wasn’t**", "", ...ruledOut.map((text) => `- ${text}`), ""] : []),
    ...(plain(header.trigger.note) ? [`**The viewer said:** ${quoted(header.trigger.note, 1000)}`, ""] : []),
    "**What happened**",
    "",
    ...story.moments.slice(-40).map((m) => `- ${m.earlier ? "Earlier" : clock(m.t - story.begin)}: ${m.text}${m.times > 1 ? `, ${m.times} times` : ""}`),
    "",
    ...(failed.length ? ["**Downloads that failed**", "", ...failed.slice(0, 5).map((url) => `- ${quoted(url, 300)}`), ...(failed.length > 5 ? [`- and ${failed.length - 5} more`] : []), ""] : []),
    "**Setup**",
    "",
    ...setup(header).map(([name, value]) => `- ${name}: ${quoted(value)}`),
    "",
    `Report ${quoted(header.id, 60)}, made with Playback Black Box.`,
  ].join("\n");
}
