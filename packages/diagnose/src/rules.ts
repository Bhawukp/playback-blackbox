/**
 * The five causes we can recognise. Each rule is one question about the facts, with one of three answers:
 * - `found`: this is the cause, with the evidence
 * - `no`: this isn't the cause, and here is why
 * - `unsure`: these notes can't tell
 *
 * Sentences here never contain text from the report itself, because a report can come from anyone.
 */
import type { Note } from "./index.ts";
import { errorName, playerCode } from "./errors.ts";
import { isNumber, type Facts } from "./facts.ts";
import { duration, nameOf, type Failure } from "./story.ts";

/** One thing we checked, and whether it agrees. Checks replace a made-up confidence number. */
export interface Check {
  ok: boolean;
  text: string;
  /** The moment in the recording that shows it. */
  t?: number;
}

export interface Finding {
  id: string;
  /** Completes the sentence "The video froze because …" */
  because: string;
  why: string;
  fix: string;
  checks: Check[];
  /** Addresses from the report that are part of the evidence. Not to be trusted: show them as plain text. */
  urls: string[];
}

export type Answer = { found: Finding } | { no: string } | { unsure: string };
export type Rule = (facts: Facts) => Answer;

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const mbps = (bits: number) => {
  const m = bits / 1e6;
  return `${m >= 10 ? Math.round(m) : m >= 0.1 ? m.toFixed(1) : m.toFixed(2)} Mbps`;
};
const emptyCheck = ({ ranOut, showing, saved, from }: Facts): Check => ({
  ok: ranOut,
  text: !showing
    ? "The viewer had no picture yet, so nothing could hide the problem"
    : ranOut
      ? `The saved video had run down to ${saved!.toFixed(1)} seconds when the picture stopped`
      : `The player still had ${saved === null ? "some" : saved.toFixed(1)} seconds of saved video, so this may not be the whole story`,
  t: from,
});

const LICENCE = ["licence", "certificate", "key"];
const isLicence = (f: Failure) => LICENCE.includes(f.type);
/** Missing subtitles never stop a video. */
const matters = (f: Failure) => f.type !== "text" && f.type !== "other";
const silent = (f: Failure) => f.kind === "silent";
const answered = (f: Failure) => !silent(f) && f.kind !== "late";

/** Something still arrived while other requests got no answer. Then the connection itself was fine. */
const othersArrived = ({ arrived, failures }: Facts) => {
  const quiet = failures.filter(silent);
  if (!quiet.length) return false;
  const first = Math.min(...quiet.map((f) => f.from));
  const last = Math.max(...quiet.map((f) => f.last));
  return arrived.some((n) => !n.cached && n.t - (isNumber(n.ms) ? n.ms : 0) > first && n.t <= last + 5000);
};

/** 1. The internet connection dropped. */
export const connection: Rule = (facts) => {
  const { notes, failures, arrived, from, to, seesDownloads, inVain } = facts;
  const quiet = failures.filter((f) => silent(f) && matters(f));
  const first = quiet[0];
  const offline = notes.findLast((n) => n.k === "page" && (n.a === "offline" || n.a === "online") && n.t <= Math.max(from, first?.from ?? 0) + 1000);
  const saidOffline = offline?.a === "offline" ? offline : null;
  const lost = notes.find((n) => n.k === "error" && n.from === "video" && n.code === 2 && n.t >= from - 5000);
  const workedBefore = arrived.some((n) => n.t < (first?.from ?? from)) || facts.story.readings.some((r) => r.t >= facts.story.opened && r.t < from && r.pos > 0);
  const others = othersArrived(facts);
  const refused = failures.some((f) => matters(f) && answered(f));

  if (!refused && (saidOffline || (workedBefore && ((first && !others) || lost || inVain.length)))) {
    const checks: Check[] = [];
    const hidden = inVain.length > 0 && !saidOffline;
    if (first) {
      const tries = quiet.reduce((sum, f) => sum + f.times, 0);
      checks.push({ ok: true, text: `${first.name} got no answer, and neither did anything after it (${tries} ${tries === 1 ? "try" : "tries"})`, t: first.from });
    }
    if (inVain.length) checks.push({ ok: true, text: `The browser asked for the video file ${inVain.length} more times and got nothing`, t: inVain[0]!.t });
    if (lost) checks.push({ ok: true, text: "The browser said that it lost the connection while downloading", t: lost.t });
    if (workedBefore) checks.push({ ok: true, text: "Everything had worked until then" });
    if (!lost) checks.push(emptyCheck(facts));
    checks.push(
      saidOffline
        ? { ok: true, text: "The device said that it was offline", t: saidOffline.t }
        : { ok: false, text: "The device didn’t say that it was offline. That is common: Wi‑Fi can stay connected while the internet behind it is gone" },
    );
    return {
      found: {
        id: "connection",
        because: hidden ? "the connection to the video was lost" : "the internet connection was lost",
        why: hidden
          ? "The video had been arriving, and then nothing came any more. Usually the viewer’s internet went away. This player doesn’t show whether your server stopped answering instead: if many viewers report it at the same time, look there."
          : "The video was fine. The viewer’s device suddenly couldn’t reach anything, so no new pieces arrived.",
        fix: seesDownloads
          ? "You can’t fix the connection, but you can handle it. Tell the viewer that they are offline, and call player.retryStreaming() (Shaka) or hls.startLoad() (hls.js) when the browser’s “online” event fires, so that the video carries on by itself."
          : "You can’t fix the connection, but you can handle it. Tell the viewer that they are offline. When the browser’s “online” event fires, load the video again and jump back to the same place.",
        checks,
        urls: [],
      },
    };
  }
  if (refused || others) return { no: "The connection worked: servers were still answering." };
  if (seesDownloads && arrived.some((n) => n.t > from - 5000)) return { no: "The connection worked: downloads still arrived around that time." };
  const after = facts.story.readings.filter((r) => r.t >= from && r.t <= to);
  const grew = after.length > 1 && after.at(-1)!.pos + after.at(-1)!.buf - after[0]!.pos - after[0]!.buf;
  if (grew && grew > 0.3) return { no: "The connection worked: video was still arriving." };
  return { unsure: "Whether the connection was up: the notes show no download around that time." };
};

/** 2. The copy protection licence failed. */
export const licence: Rule = (facts) => {
  const { notes, failures, protection, from, saved } = facts;
  const failed = failures.find(isLicence);
  const error = notes.find((n) => playerCode(n)! >= 6000 && playerCode(n)! < 7000 && n.t >= from - 10_000);
  const code = error ? playerCode(error) : null;
  const keys = notes.findLast((n) => n.k === "drm" && Array.isArray(n.keys));
  const has = (status: string) => (keys?.keys as unknown[] | undefined)?.includes(status) ?? false;
  const expired = has("expired") || code === 6014;
  const blocked = has("output-restricted") || code === 6013;
  const accepted = notes.some((n) => n.k === "drm" && (n.licence === "accepted" || has("usable")));

  if (failed || error || expired || blocked) {
    const checks: Check[] = [];
    if (failed) checks.push({ ok: true, text: `${failed.name} ${wordsFor(failed)}, ${times(failed.times)}`, t: failed.from });
    if (error) checks.push({ ok: true, text: `The player’s own error, ${errorName(error)}, is about copy protection`, t: error.t });
    if (keys && (has("expired") || has("output-restricted"))) checks.push({ ok: true, text: expired ? "The browser said that the licence had expired" : "The browser said that this screen isn’t allowed to show the video", t: keys.t });
    const waiting = saved !== null && saved > 1;
    checks.push({
      ok: waiting,
      text: waiting ? `The video itself had arrived: ${saved.toFixed(1)} seconds were saved, but locked` : "No video was saved yet, so the downloads may also have had a problem",
    });
    const refused = failed?.kind === "refused";
    const [because, why, fix] = blocked
      ? ["this screen isn’t allowed to show it", "The licence says that the video may only go to a protected screen, and this one isn’t.", "Offer a lower quality with softer rules, and check the output protection (HDCP) in your licence settings. A cable, adapter or screen recorder can also cause this."]
      : expired
        ? ["its copy protection licence ran out", "The licence that unlocks the video was only valid for a limited time, and that time was over.", "Make licences last longer than the longest film, or renew them while playing. A wrong clock on the device does the same, which is common on TVs."]
        : code === 6001
          ? ["this browser can’t open its copy protection", "The video uses a kind of copy protection that this browser doesn’t have.", "Offer Widevine (Chrome, Android), PlayReady (Edge, many TVs) and FairPlay (Safari). Also check that the page uses HTTPS."]
          : code === 6008
            ? ["its copy protection licence was not accepted", "The licence server answered, but the browser couldn’t use what it sent.", "Check that the server sends the plain licence. If it is wrapped in JSON or base64, unwrap it with a response filter."]
            : [
                refused ? "its copy protection licence was refused" : "its copy protection licence didn’t arrive",
                "The video is locked, and only a licence can unlock it. The player asked for one and didn’t get it, so it had nothing it could show.",
                refused
                  ? "The licence server said no. Check the login or token that your app sends with the licence request: it is often missing or expired. Then check that this viewer may watch this film."
                  : "Check that the licence server is running, that its address in the player’s settings is right, and that it allows your website (CORS).",
              ];
    return { found: { id: "licence", because: because!, why: why!, fix: fix!, checks, urls: failed?.urls ?? [] } };
  }
  if (protection === null) return { no: "This video has no copy protection." };
  if (accepted) return { no: "The copy protection licence was accepted." };
  return { unsure: "Whether copy protection was involved." };
};

const wordsFor = (f: Failure) =>
  ({
    missing: "wasn’t found",
    refused: "was refused",
    server: "failed on the server",
    "turned-down": "was turned down",
    late: "took too long",
    silent: "got no answer",
    unusable: "arrived, but couldn’t be used",
  })[f.kind] + (f.status && f.status >= 400 ? ` (${f.status})` : "");

/** 3. A file is missing, or the server failed. */
export const server: Rule = (facts) => {
  const { failures, live, arrived } = facts;
  const candidates = failures.filter((f) => matters(f) && !isLicence(f));
  const { useless, rejected } = facts;
  if (!failures.some(matters) && (rejected || (useless.length && facts.ranOut))) {
    return {
      found: {
        id: "server",
        because: "the pieces that arrived couldn’t be played",
        why: "The server sent the video and said that all was well, but the browser couldn’t show what was in it. So the saved seconds ran out.",
        fix: "Download one of these pieces and look inside. It may be an error page that your server or CDN sent as a success (200), or a file that was cut short or packaged wrongly. If it happens on one kind of device only, that device probably can’t play this format.",
        checks: [
          ...(rejected ? [{ ok: true, text: `The browser said that it couldn’t use what it got (error ${errorName(rejected)})`, t: rejected.t }] : []),
          ...(useless.length ? [{ ok: true, text: `${useless.length} pieces arrived completely, and the saved video didn’t grow`, t: useless[0]!.t }] : []),
          ...(facts.seesDownloads ? [{ ok: true, text: "No download failed, so the connection was fine" }] : []),
          emptyCheck(facts),
        ],
        urls: [...new Set(useless.map((n) => String(n.url)))].slice(0, 3),
      },
    };
  }
  const failed = candidates.find(answered) ?? (othersArrived(facts) || !arrived.length ? candidates.find(silent) : undefined);
  if (!failed && failures.some(isLicence)) return { no: "The video’s own files arrived." };
  if (!failed) return facts.seesDownloads ? { no: "No server answered with an error." } : { unsure: "Whether a server answered with an error: this player doesn’t show its downloads." };

  const what = failed.type === "playlist" ? "its playlist" : failed.type === "file" ? "the video file" : failed.type === "audio" ? "a piece of its sound" : "a piece of it";
  const other = arrived.findLast((n) => Math.abs(n.t - failed.from) < 20_000);
  const checks: Check[] = [
    { ok: true, text: `${failed.name} ${wordsFor(failed)}, ${times(failed.times)}`, t: failed.from },
    other
      ? { ok: true, text: "Other downloads worked around the same time, so the connection was fine", t: other.t }
      : { ok: false, text: "No other download worked around the same time, so we can’t be sure that the connection was fine" },
    { ok: failed.over === Infinity, text: failed.over === Infinity ? "It never arrived" : `It did arrive in the end, ${duration(failed.over - failed.from)} later`, ...(failed.over === Infinity ? {} : { t: failed.over }) },
    emptyCheck(facts),
  ];
  const found = (because: string, why: string, fix: string): Answer => ({ found: { id: "server", because, why, fix, checks, urls: failed.urls } });

  if (failed.kind === "missing") {
    return found(
      `${what} is missing on the server`,
      failed.type === "playlist"
        ? "The playlist tells the player which pieces to fetch. The server says that it doesn’t exist."
        : "A video arrives in small pieces. The player asked for the next one, and the server said that it doesn’t exist. The picture kept moving until the saved seconds ran out.",
      live
        ? "Check that this file is on the server. On a live channel, pieces are often deleted too early: keep each one a little longer than the playlist lists it."
        : "Check that this file is on the server or CDN. If it isn’t, upload the video again. If it is, the playlist names it wrongly.",
    );
  }
  if (failed.kind === "refused") {
    return found(`the server refused to hand over ${what}`, "The server has the file, but wouldn’t give it to this viewer.", "Check the token or signed address. They often expire while someone is watching: make them last longer than the film, or renew them. Also check country limits.");
  }
  if (failed.kind === "server") {
    return found("the server failed", "The server had a problem of its own, so the player got an error instead of the video.", "Look at the logs of your server or CDN at the time of this report. If it was overloaded, a CDN or more retries in the player’s settings help.");
  }
  if (failed.kind === "turned-down") {
    return found(`the server turned down the request for ${what}`, "The server answered, but not with the video.", failed.status === 429 ? "The server got too many requests (429). Raise its limit, or put a CDN in front of it." : "Look up this status code in the logs of your server or CDN. The request itself was probably wrong.");
  }
  if (failed.kind === "unusable") {
    return found(`${what} arrived damaged`, "The file arrived, but the player couldn’t use it.", "Download the file and check it. It may be cut short, or an error page with the wrong name.");
  }
  return found(
    `the server for ${what} never answered`,
    "The request got no answer at all. The two usual reasons are a server that doesn’t allow your website, and an address that is wrong or blocked.",
    "Open the browser’s developer tools on your page and look for a CORS error. If there is one, let the server send “Access-Control-Allow-Origin” for your website. If not, check the address, and that it starts with https.",
  );
};

const STUCK_AFTER = 3; // refreshes that brought nothing new
const STUCK_MS = 5000;

/** 4. The playlist of a live channel stopped changing. */
export const stale: Rule = (facts) => {
  const { arrived, live, from, seesDownloads } = facts;
  if (live === false) return { no: "This isn’t a live channel." };
  if (live === null) return seesDownloads ? { no: "The video wasn’t loaded yet, so a live playlist can’t have stopped." } : { unsure: "Whether this is a live channel." };

  const lists = new Map<unknown, Note[]>();
  for (const n of arrived) if (n.type === "playlist" && typeof n.hash === "string") lists.set(n.url, [...(lists.get(n.url) ?? []), n]);
  let watched = false;
  for (const [url, all] of lists) {
    const newest = all.at(-1)!;
    if (all.length < 3 || newest.t < from - 15_000) continue; // no longer in use
    watched = true;
    const changes = all.filter((n, i) => i > 0 && n.hash !== all[i - 1]!.hash);
    const lastChange = changes.at(-1) ?? all[0]!;
    const same = all.filter((n) => n.t > lastChange.t);
    const still = newest.t - lastChange.t;
    const rhythm = changes.length > 1 ? (lastChange.t - changes[0]!.t) / (changes.length - 1) : null;
    // Some DASH channels never change their playlist, and count the pieces instead. That is healthy.
    const counts = typeof url === "string" && url.endsWith(".mpd") && !changes.length;
    if (counts || same.length < STUCK_AFTER || still < Math.max(STUCK_MS, (rhythm ?? 0) * 2.5) || lastChange.t > from) continue;
    return {
      found: {
        id: "stale",
        because: "the live channel stopped sending new pieces",
        why: "A live channel keeps adding new pieces to its playlist. The playlist still arrived, but nothing new was on it, so the player ran out of video.",
        fix: "The player and the viewer’s internet are fine. Check the encoder or packager that makes the channel: it has probably stopped or lost its input. Also check that your CDN doesn’t keep old playlists for longer than one piece lasts.",
        checks: [
          { ok: true, text: `The playlist was fetched ${same.length} more times without anything new, for ${duration(still)}`, t: same[0]!.t },
          rhythm ? { ok: true, text: `Before that, it changed about every ${duration(rhythm)}`, t: lastChange.t } : { ok: false, text: "We never saw it change, so we can’t compare" },
          { ok: !facts.failures.some(matters), text: facts.failures.some(matters) ? "Some downloads failed as well" : "No download failed" },
          emptyCheck(facts),
        ],
        urls: typeof url === "string" ? [url] : [],
      },
    };
  }
  return watched ? { no: "The live playlist kept changing, as it should." } : { unsure: "Whether the live playlist kept changing: it was fetched too few times." };
};

/** 5. The internet was too slow for the video. */
export const slow: Rule = (facts) => {
  const { failures, speed, needs, supply, ranOut, from, waiting } = facts;
  const others = failures.filter((f) => matters(f) && f.kind !== "late");
  const late = failures.find((f) => f.kind === "late" && matters(f));
  const tooSlow = speed !== null && needs !== null && speed < needs * 1.1;
  // Weak evidence, so it counts only for a player that hides its downloads.
  const trickle = !facts.seesDownloads && supply !== null && !supply.stopped && supply.arrived > 0.3 && supply.arrived / supply.seconds < 0.9;

  if (ranOut && !others.length && (tooSlow || late || trickle || waiting)) {
    const checks: Check[] = [];
    if (speed !== null && needs !== null) {
      checks.push({ ok: tooSlow, text: tooSlow ? `Video arrived at ${mbps(speed)}, and this quality needs ${mbps(needs)}` : `The speed we measured, ${mbps(speed)}, should have been enough for this quality (${mbps(needs)})`, t: from });
    }
    if (late) checks.push({ ok: true, text: `${late.name} took so long that the player stopped waiting, ${times(late.times)}`, t: late.from });
    if (waiting) checks.push({ ok: true, text: `${nameOf(waiting)} had been arriving for ${duration(waiting.ms as number)}, and still wasn’t complete`, t: waiting.t });
    if (supply) {
      const little = supply.arrived / supply.seconds < 0.9;
      checks.push({ ok: little, text: `Around the freeze, ${duration(supply.arrived * 1000)} of new video arrived in ${duration(supply.seconds * 1000)}` });
    }
    checks.push({ ok: true, text: "No server answered with an error" }, emptyCheck(facts));
    if (facts.seesDownloads === false) checks.splice(-2, 1); // a plain <video> can't tell us that
    // The report came before the slow piece did, so its speed is unknown.
    const early = Boolean(waiting) && !tooSlow && !late && !trickle;
    const serverSlow = late && !tooSlow && speed !== null;
    return {
      found: {
        id: "slow",
        because: early ? "a piece of it arrived too slowly" : serverSlow ? "the server was too slow" : trickle ? "it arrived too slowly" : "the internet was too slow for it",
        why: early
          ? "The server had started to send a piece, but it took so long that the player ran out of video. The report was made before the piece was complete, so we can’t tell whether the viewer’s internet or your server was slow."
          : serverSlow
          ? "The connection was fast enough, but a piece took so long that the player ran out of video while waiting."
          : trickle
            ? "The video did arrive, but slower than it was watched, so the saved seconds ran out. This player doesn’t show whether the viewer’s internet or your server was slow."
            : "The pieces did arrive, but each took longer to download than to watch. So the player used up its saved seconds, and had to wait.",
        fix: early
          ? "Look for more reports from the same time. Many viewers at once means that your server or CDN was slow. If it’s only one, it was probably their internet, and a lower quality for slow connections helps."
          : serverSlow
          ? `Check how fast your server or CDN answers for this file. The first viewer of a film often waits longest, because the CDN doesn’t have it yet.`
          : facts.seesDownloads
            ? "Offer a lower quality for slow connections, and let the player start with it. If you already do, save more seconds ahead (streaming.bufferingGoal in Shaka, maxBufferLength in hls.js)."
            : "This is one file in one quality, so the player can’t choose a smaller one. Make the file smaller, or offer several qualities with HLS or DASH.",
        checks,
        urls: late?.urls ?? [],
      },
    };
  }
  if (speed !== null && needs !== null && !tooSlow) return { no: `The internet was fast enough while it worked: ${mbps(speed)}, and this quality needs ${mbps(needs)}.` };
  if (!ranOut) return { no: "The player still had saved video, so it wasn’t waiting for the internet." };
  return { unsure: "How fast the internet was." };
};
