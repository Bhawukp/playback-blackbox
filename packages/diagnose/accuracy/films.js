/* Prepares the films for the accuracy test. The rules were written with "Spring", so that film is never used here.
   Needs ffmpeg. Everything goes into .films, which is not committed. */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const KID = "00112233445566778899aabbccddeeff";
const KEY = "0f0e0d0c0b0a09080706050403020100";
export const LOW = 500_000; // bits a second of the lowest quality
export const PLAIN = 900_000;
export const SECONDS = 180;

/* Mistakes found with the practice films were used to improve the rules. So the published numbers come from two other films,
   which played no part in that. Only three minutes of each are used. */
export const FILMS = {
  practice: {
    sintel: { from: "https://download.blender.org/durian/trailer/sintel_trailer-480p.mp4", piece: 4, repeat: 9 },
    bunny: { from: "https://download.blender.org/peach/trailer/trailer_480p.mov", piece: 6, repeat: 9 },
  },
  final: {
    elephants: { from: "https://download.blender.org/ED/elephantsdream-480-h264-st-aac.mov", piece: 4, start: 120 },
    tears: { from: "https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov", piece: 6, start: 120 },
  },
};

export async function prepare(folder, list) {
  const root = resolve(folder);
  for (const [name, { from, piece, start = 0, repeat = 0 }] of Object.entries(list)) {
    const done = `${root}/${name}`;
    if (existsSync(done)) continue;
    const dir = `${root}/${name}.part`;
    await rm(dir, { recursive: true, force: true });
    for (const lane of [0, 1, 2]) await mkdir(`${dir}/${lane}`, { recursive: true });
    // First a small copy, so that only the needed part is downloaded, and only once.
    await run(
      "ffmpeg",
      ["-v", "error", "-y", "-ss", String(start), "-i", from, "-t", String(SECONDS), "-map", "0:v:0", "-map", "0:a:0", "-c", "copy", "original.mov"],
      { cwd: dir },
    );
    const input = ["-v", "error", "-y", "-stream_loop", String(repeat), "-i", "original.mov", "-t", String(SECONDS)];
    const picture = (bits) => [
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "24",
      "-g",
      "48",
      "-sc_threshold",
      "0",
      "-b:v",
      String(bits),
      "-maxrate",
      String(bits),
      "-bufsize",
      String(bits),
    ];
    const sound = ["-c:a", "aac", "-b:a", "96k", "-ac", "2", "-ar", "48000"];
    // One set of pieces, with a playlist for DASH and one for HLS.
    await Promise.all([
      run(
        "ffmpeg",
        [
          ...input,
          "-map",
          "0:v",
          "-map",
          "0:v",
          "-map",
          "0:a",
          ...picture(LOW),
          ...sound,
          "-b:v:1",
          "1200k",
          "-maxrate:v:1",
          "1200k",
          "-bufsize:v:1",
          "1200k",
          "-filter:v:0",
          "scale=480:270,setsar=1",
          "-filter:v:1",
          "scale=960:540,setsar=1",
          "-f",
          "dash",
          "-hls_playlist",
          "1",
          "-seg_duration",
          String(piece),
          "-use_template",
          "1",
          "-use_timeline",
          "0",
          "-adaptation_sets",
          "id=0,streams=v id=1,streams=a",
          "-init_seg_name",
          "$RepresentationID$/init.mp4",
          "-media_seg_name",
          "$RepresentationID$/$Number$.mp4",
          "main.mpd",
        ],
        { cwd: dir },
      ),
      run(
        "ffmpeg",
        [...input, "-map", "0:v", "-map", "0:a", "-vf", "scale=640:360,setsar=1", ...picture(PLAIN), ...sound, "-movflags", "+faststart", "film.mp4"],
        { cwd: dir },
      ),
      run(
        "ffmpeg",
        [
          ...input,
          "-map",
          "0:v",
          "-vf",
          "scale=640:360,setsar=1",
          ...picture(LOW),
          "-movflags",
          "+frag_keyframe+empty_moov+default_base_moof+global_sidx",
          "-encryption_scheme",
          "cenc-aes-ctr",
          "-encryption_key",
          KEY,
          "-encryption_kid",
          KID,
          "locked.mp4",
        ],
        { cwd: dir },
      ),
    ]);
    await writeFile(`${dir}/locked.mpd`, lockedList(await readFile(`${dir}/locked.mp4`)));
    await rename(dir, done);
  }
}

/** The player needs to know where the index of the locked file is. */
function lockedList(file) {
  let at = 0;
  while (file.toString("latin1", at + 4, at + 8) !== "sidx") {
    at += file.readUInt32BE(at);
    if (at >= file.length) throw new Error("the locked film has no index");
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" xmlns:cenc="urn:mpeg:cenc:2013" type="static" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" mediaPresentationDuration="PT${SECONDS}S" minBufferTime="PT2S">
  <Period>
    <AdaptationSet contentType="video" mimeType="video/mp4">
      <ContentProtection schemeIdUri="urn:mpeg:dash:mp4protection:2011" value="cenc" cenc:default_KID="00112233-4455-6677-8899-aabbccddeeff"/>
      <ContentProtection schemeIdUri="urn:uuid:e2719d58-a985-b3c9-781a-b030af78d30e" value="ClearKey1.0"/>
      <Representation id="v" codecs="avc1.4d401e" width="640" height="360" bandwidth="${LOW}">
        <BaseURL>locked.mp4</BaseURL>
        <SegmentBase indexRange="${at}-${at + file.readUInt32BE(at) - 1}"><Initialization range="0-${at - 1}"/></SegmentBase>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>
`;
}
