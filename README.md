# Playback Black Box

A flight recorder for web video players. When a viewer says "it froze", you see what went wrong and how to fix it.

> **Status:** early build. The recorder works with Shaka Player and plain `<video>`, saves reports as files, and the
> website opens them. The npm package isn't released yet. The [plan](./PLAN.md) shows what is done and what is next.

## How it will work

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
| [packages/diagnose](./packages/diagnose) | Turns a recording into plain facts, and later into a cause |
| [apps/web](./apps/web) | The website, on Next.js |
| [apps/server](./apps/server) | The small server that stores reports, on Cloudflare Workers |
| [prototype](./prototype) | The design prototype. A reference, never deployed |

## Run it

You need [Node 24](https://nodejs.org) and Google Chrome.

```bash
npm install
npm run dev        # the website, at http://localhost:3000, the recorder test page at /lab, the report page at /r
npm test           # unit and server tests
npm run test:e2e   # the website in real Chrome
npm run lint
```

## Deploy the website on Vercel

1. Import this repo in Vercel.
2. Set **Root Directory** to `apps/web`. Leave every other setting as it is.
3. Deploy. No environment variables are needed yet.

## Credits

Film frames and clips: [Spring](https://studio.blender.org/films/spring/) by Blender Foundation,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped and shortened.

## License

[MIT](./LICENSE) © 2026 Bhawuk Pahuja. The film material above keeps its own licence. Issues and ideas are welcome.
