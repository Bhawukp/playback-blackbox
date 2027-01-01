/**
 * What the player's error codes mean, in simple English. Adapted from the guide in StreamDoctor
 * (github.com/Bhawukp/streamdoctor, MIT, same author). Codes and names match shaka.util.Error.Code.
 */
import type { Note } from "./index.ts";

export interface ErrorHelp {
  /** hls.js uses names instead of numbers. */
  code: number | string;
  /** The name that the player's own documentation uses. */
  name: string;
  means: string;
  tryThis: string;
}

type Row = [name: string, means: string, tryThis: string];

const SHAKA: Record<number, Row> = {
  1001: ["BAD_HTTP_STATUS", "A server answered with an error, such as “not found” or “not allowed”.", "Open the failed address yourself, and check its status."],
  1002: ["HTTP_ERROR", "A request got no answer at all.", "Check the connection. If only one address fails, check that its server allows your website (CORS)."],
  1003: ["TIMEOUT", "A request took longer than the player was willing to wait.", "Compare the size of the pieces with the internet speed, and check how fast the server answers."],
  3014: ["MEDIA_SOURCE_OPERATION_FAILED", "The browser refused a piece of video.", "Check that the piece is complete, and that the codec in the playlist matches the one in the file."],
  3015: ["MEDIA_SOURCE_OPERATION_THREW", "The browser failed while adding a piece of video. This is most common on TVs.", "Try the same model and software version. Look for a quality change just before the error."],
  3016: ["VIDEO_ERROR", "The browser couldn’t decode the video.", "Check that this device can play the codec, and that the copy protection key is the right one."],
  3017: ["QUOTA_EXCEEDED_ERROR", "The device ran out of memory for video.", "Save fewer seconds ahead on this device (streaming.bufferingGoal and bufferBehind), or limit the quality."],
  4000: ["UNABLE_TO_GUESS_MANIFEST_TYPE", "The player couldn’t tell what kind of playlist this is.", "Open the address. If it shows a normal page, the address is wrong. Otherwise pass the type to player.load()."],
  4001: ["DASH_INVALID_XML", "The playlist is damaged, or isn’t a playlist.", "Open the address, and look for an error page or a file that stops halfway."],
  4012: ["RESTRICTIONS_CANNOT_BE_MET", "No quality is left that this device may play.", "Check the limits in your player settings, and what the copy protection allows on this screen."],
  4015: ["HLS_PLAYLIST_HEADER_MISSING", "The playlist doesn’t start the way a playlist must.", "Open the address. It often returns an error page instead."],
  4032: ["CONTENT_UNSUPPORTED_BY_BROWSER", "This browser can’t play the formats that this video comes in.", "Offer an H.264 and AAC version, which nearly every device can play."],
  4036: ["NO_VARIANTS", "The playlist has no version that this device can play.", "Check the codecs and sound groups that the playlist names."],
  6001: ["REQUESTED_KEY_SYSTEM_CONFIG_UNAVAILABLE", "This browser doesn’t have the copy protection that the video asks for.", "Offer Widevine, PlayReady and FairPlay, and check that the page uses HTTPS."],
  6002: ["FAILED_TO_CREATE_CDM", "The browser has the copy protection, but couldn’t start it.", "Try outside a private window, and update the browser."],
  6006: ["FAILED_TO_GENERATE_LICENSE_REQUEST", "The browser couldn’t ask for a licence, because the data in the video is wrong.", "Check the copy protection data (PSSH) in the video files."],
  6007: ["LICENSE_REQUEST_FAILED", "The request for a copy protection licence failed.", "Check the licence address, and the login or token that your app sends with it."],
  6008: ["LICENSE_RESPONSE_REJECTED", "The licence arrived, but the browser didn’t accept it.", "Check that the server sends the plain licence. If it is wrapped in JSON, unwrap it with a response filter."],
  6010: ["ENCRYPTED_CONTENT_WITHOUT_DRM_INFO", "The video is locked, but the playlist doesn’t say how to unlock it.", "Add the copy protection details to the playlist."],
  6012: ["NO_LICENSE_SERVER_GIVEN", "The video is locked, but the player wasn’t told where to get a licence.", "Set drm.servers in the player’s settings."],
  6014: ["EXPIRED", "The copy protection licence ran out while watching.", "Make licences last longer or renew them, and check the clock on the device."],
  6015: ["SERVER_CERTIFICATE_REQUIRED", "This copy protection needs a certificate first.", "Set the certificate address in the player’s settings. FairPlay always needs one."],
  7000: ["LOAD_INTERRUPTED", "Another video was opened before this one was ready.", "Usually harmless. If it isn’t expected, check which code calls load() twice."],
};

const BROWSER: Record<number, Row> = {
  1: ["MEDIA_ERR_ABORTED", "Loading the video was stopped.", "Check which code changed or removed the video."],
  2: ["MEDIA_ERR_NETWORK", "The browser lost the connection while it was downloading the video.", "Load the video again at the same place when the connection is back."],
  3: ["MEDIA_ERR_DECODE", "The browser couldn’t decode the video.", "Check that the file isn’t damaged, and that this device can play its codec."],
  4: ["MEDIA_ERR_SRC_NOT_SUPPORTED", "The browser can’t open this address or this format.", "Open the address yourself. It may be missing, blocked, or in a format that this browser can’t play."],
};

/** hls.js has names (Hls.ErrorDetails) instead of numbers. `same` is Shaka's number for the same problem, so that one rule can read both. */
const HLS: Record<string, { same?: number; means: string; tryThis: string }> = {
  manifestLoadError: { same: 1001, means: "The playlist couldn’t be loaded.", tryThis: "Open its address yourself. If it opens there, its server may not allow your website (CORS)." },
  manifestLoadTimeOut: { same: 1003, means: "The playlist took too long to arrive.", tryThis: "Check how fast the server answers." },
  manifestParsingError: { same: 4015, means: "The playlist is damaged, or isn’t a playlist.", tryThis: "Open the address. It often returns an error page instead." },
  manifestIncompatibleCodecsError: { same: 4032, means: "This browser can’t play the formats that this video comes in.", tryThis: "Offer an H.264 and AAC version, which nearly every device can play." },
  levelLoadError: { same: 1001, means: "The list of pieces couldn’t be loaded.", tryThis: "Open its address yourself, and check its status." },
  levelLoadTimeOut: { same: 1003, means: "The list of pieces took too long to arrive.", tryThis: "Check how fast the server answers." },
  fragLoadError: { same: 1001, means: "A piece couldn’t be loaded, and hls.js stopped trying.", tryThis: "Open the failed address yourself. After a lost connection, hls.startLoad() makes it try again." },
  fragLoadTimeOut: { same: 1003, means: "A piece took longer than the player was willing to wait.", tryThis: "Compare the size of the pieces with the internet speed, and check how fast the server answers." },
  fragParsingError: { same: 3014, means: "A piece arrived, but hls.js couldn’t read it.", tryThis: "Download the piece and check it. It may be cut short, or an error page with the wrong name." },
  fragDecryptError: { means: "A piece couldn’t be unlocked.", tryThis: "Check that the key in the playlist is the one that the pieces were locked with." },
  bufferAppendError: { same: 3014, means: "The browser refused a piece of video.", tryThis: "Check that the piece is complete, and that the codec in the playlist matches the one in the file." },
  bufferAppendingError: { same: 3014, means: "The browser refused a piece of video.", tryThis: "Check that the piece is complete, and that the codec in the playlist matches the one in the file." },
  bufferAddCodecError: { same: 4032, means: "This browser can’t play the codec of this video.", tryThis: "Offer an H.264 and AAC version, which nearly every device can play." },
  bufferFullError: { same: 3017, means: "The device ran out of memory for video.", tryThis: "Save fewer seconds ahead on this device (maxBufferLength and backBufferLength)." },
  keyLoadError: { same: 1001, means: "The key that unlocks the video couldn’t be loaded.", tryThis: "Open the address of the key, and check the login that it needs." },
  keySystemNoAccess: { same: 6001, means: "This browser doesn’t have the copy protection that the video asks for.", tryThis: "Offer Widevine, PlayReady and FairPlay, and check that the page uses HTTPS." },
  keySystemNoConfiguredLicense: { same: 6012, means: "The video is locked, but the player wasn’t told where to get a licence.", tryThis: "Set drmSystems and emeEnabled in the hls.js settings." },
  keySystemLicenseRequestFailed: { same: 6007, means: "The request for a copy protection licence failed.", tryThis: "Check the licence address, and the login or token that your app sends with it." },
  keySystemSessionUpdateFailed: { same: 6008, means: "The licence arrived, but the browser didn’t accept it.", tryThis: "Check that the server sends the plain licence. If it is wrapped in JSON, unwrap it with licenseResponseCallback." },
  keySystemStatusOutputRestricted: { same: 6013, means: "The licence doesn’t allow this screen.", tryThis: "Offer a lower quality with softer rules, and check the output protection (HDCP) in your licence settings." },
};
const hlsRow = ({ code, from }: Note) => (from === "hls.js" && typeof code === "string" && Object.hasOwn(HLS, code) ? HLS[code] : undefined);

/** The error number of a player, in Shaka's numbers. Null for a browser error, and for an error that we don't know. */
export function playerCode(note: Note): number | null {
  if (note.k !== "error") return null;
  return note.from === "shaka" && typeof note.code === "number" ? note.code : (hlsRow(note)?.same ?? null);
}

/** How we call an error in a sentence. A name is only used when it is one of ours, because a report can hold any text. */
export function errorName(note: Note): string {
  if (hlsRow(note)) return note.code as string;
  return typeof note.code === "number" && Number.isFinite(note.code) ? String(Math.floor(note.code)) : "0";
}

/** Every different error in these notes, explained. Codes that we have no explanation for are left out. */
export function explainErrors(notes: readonly Note[]): ErrorHelp[] {
  const found = new Map<string, ErrorHelp>();
  for (const note of notes) {
    const { k, code, from } = note;
    const named = k === "error" && hlsRow(note);
    if (named) found.set(code as string, { code: code as string, name: code as string, means: named.means, tryThis: named.tryThis });
    if (k !== "error" || typeof code !== "number") continue;
    const table = from === "shaka" ? SHAKA : BROWSER;
    const row = Object.hasOwn(table, code) ? table[code] : undefined;
    if (row) found.set(`${row[0]}`, { code, name: row[0], means: row[1], tryThis: row[2] });
  }
  return [...found.values()];
}
