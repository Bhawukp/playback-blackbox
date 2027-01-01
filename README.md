# Playback Black Box

A flight recorder for web video players. When a viewer says "it froze", you see what went wrong and how to fix it.

> **Status:** early build. The recorder works with Shaka Player, hls.js and plain `<video>`. Reports go to your own free server or to a file, and the
> website sorts them, names the cause and suggests a fix. The npm package isn't released yet. The [plan](./PLAN.md) shows what is done and what is next.

## How it works

```js
import { createBlackbox } from "playback-blackbox";

const box = createBlackbox({ server: "https://blackbox.your-site.com", key: "YOUR_PROJECT_KEY" });

box.attach(player); // the Shaka player, Hls object or <video> you already have
box.report();       // from your "Report a problem" button
```

- **Keep your own player.** The package doesn't include or replace one.
- **Only what you ask for.** Notes stay on the viewer's device until they report a problem.
- **Private.** Videos are never copied. Reports go to your own server, and there is no default address.

## What is in this repo

| Folder | What it is |
|---|---|
| [packages/recorder](./packages/recorder) | The npm package, `playback-blackbox` |
| [packages/diagnose](./packages/diagnose) | Turns a recording into a cause, with evidence and a fix |
| [apps/web](./apps/web) | The website, on Next.js |
| [apps/server](./apps/server) | The small server that stores reports, on Cloudflare Workers |
| [prototype](./prototype) | The design prototype. A reference, never deployed |

## What it can recognise

| Cause | How it knows |
|---|---|
| A file is missing, or the server failed | The status of the request, while other downloads still work |
| The internet was too slow | The speed of the last pieces, compared with what the quality needs |
| The connection was lost | Every request stops getting an answer |
| The copy protection licence failed | The licence request, the key status and the player's error |
| A live channel stopped | The playlist still arrives, but nothing new is on it |

If none of them fits, it says "we don't know", and shows what it ruled out. A plain `<video>` hides its downloads, so there it can only
recognise a lost connection and a video that arrives too slowly.

## How often is it right?

**In the last test, all 230 answers were right.** We broke real films on a real server, made real reports in Chrome 159, and compared each answer with
what was really broken (1 Jan 2027, [every run](./packages/diagnose/accuracy/results.json)). The first rows are Shaka Player, unless they name another player.

| What we broke | Right | We don't know | Wrong |
|---|---|---|---|
| Pieces are missing (404) | 10 of 10 | 0 | 0 |
| Pieces are refused (403) | 10 of 10 | 0 | 0 |
| The server fails (500 or 503) | 10 of 10 | 0 | 0 |
| Pieces arrive damaged | 10 of 10 | 0 | 0 |
| The internet is too slow | 10 of 10 | 0 | 0 |
| The device goes offline | 10 of 10 | 0 | 0 |
| Wi-Fi stays, but the internet behind it is gone | 10 of 10 | 0 | 0 |
| A live channel gets stuck | 10 of 10 | 0 | 0 |
| The copy protection licence fails | 10 of 10 | 0 | 0 |
| Plain `<video>`: the internet is too slow | 10 of 10 | 0 | 0 |
| Plain `<video>`: the internet is gone | 10 of 10 | 0 | 0 |
| Nothing is wrong, and the viewer jumps, pauses or just watches | 10 of 10 | 0 | 0 |
| One download fails, and the second try works | 10 of 10 | 0 | 0 |
| hls.js: pieces are missing (404) | 10 of 10 | 0 | 0 |
| hls.js: pieces are refused (403) | 10 of 10 | 0 | 0 |
| hls.js: the server fails (500 or 503) | 10 of 10 | 0 | 0 |
| hls.js: pieces arrive damaged | 10 of 10 | 0 | 0 |
| hls.js: the internet is too slow | 10 of 10 | 0 | 0 |
| hls.js: the device goes offline | 10 of 10 | 0 | 0 |
| hls.js: the internet behind the Wi-Fi is gone | 10 of 10 | 0 | 0 |
| hls.js: a live channel gets stuck | 10 of 10 | 0 | 0 |
| hls.js: nothing is wrong | 10 of 10 | 0 | 0 |
| hls.js: one download fails, and the second try works | 10 of 10 | 0 | 0 |

- The two films, *Elephants Dream* and *Tears of Steel*, were not used to write or improve the rules.
- Earlier runs with them, without hls.js, gave 124 of 128, then twice one "we don't know" and no wrong answer. Damaged pieces were the weak spot. That was
  already known from our practice films, and was fixed with those.
- All right doesn't mean always right: one of those cases was "we don't know" an hour earlier, with nearly the same rules.
- It is a laboratory test: Chrome only, and one problem at a time. Real life mixes problems, so expect more "we don't know" there.
- Repeat it with `npm run accuracy -- 10 final`, or on GitHub: Actions, Measure.

## Your own server

Reports go to a small server on your own free Cloudflare account. [The guide](./apps/server/README.md) has every command and takes about ten
minutes. Then `/inbox` on the website shows your reports, with the same problems grouped together.

| Mode | When a report is sent |
|---|---|
| `on-demand` (default) | When the viewer reports a problem |
| One viewer | By itself, for one device, for 48 hours. The inbox makes the link |
| `automatic` | By itself after an error or a long freeze, five a day for each device |
| `off` | Never |

A report survives a lost connection, a busy server and a closed page: it waits on the device and is sent later, once.

**Speed, measured on a laptop** with the local version of Cloudflare's engine and reports of 25 KB. Numbers from the real server will follow.

| | Half within | 95% within | Failed |
|---|---|---|---|
| Store 25 reports, 5 at once | 530 ms | 608 ms | 0 |
| Read 200 times, 10 at once | 135 ms | 231 ms | 0 |

## Run it

You need [Node 24](https://nodejs.org) and Google Chrome.

```bash
npm install
npm run dev        # the website, at http://localhost:3000: /zoo breaks videos, /r opens reports, /inbox lists them, /lab uses your own server
npm test           # unit and server tests
npm run test:e2e   # the website in real Chrome
npm run accuracy   # breaks real films and counts the right answers. Needs ffmpeg
npm run lint
```

## Deploy the website on Vercel

1. Import this repo in Vercel.
2. Set **Root Directory** to `apps/web`. Leave every other setting as it is.
3. Deploy. Environment variables are optional: with [these two](./apps/server/README.md#use-it), the test page sends to your server instead of saving a file.

## Credits

Accuracy test: [Elephants Dream](https://orange.blender.org), [Big Buck Bunny](https://peach.blender.org), [Sintel](https://durian.blender.org) and
[Tears of Steel](https://mango.blender.org) by Blender Foundation. They are downloaded for the test, and aren't in this repo.

Film frames and clips: [Spring](https://studio.blender.org/films/spring/) by Blender Foundation,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped and shortened.

## License

[MIT](./LICENSE) © 2026 Bhawuk Pahuja. The film material above keeps its own licence. Issues and ideas are welcome.
