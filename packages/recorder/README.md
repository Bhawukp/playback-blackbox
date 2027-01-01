# playback-blackbox

A flight recorder for web video players. When a viewer says "it froze", you find out what went wrong.

**Not released yet.** Recording and sending work.

## Use it

```js
import { createBlackbox } from "playback-blackbox";

const box = createBlackbox({
  server: "https://your-black-box-server", // without it, a report is saved as a file
  key: "YOUR_PUBLIC_KEY",
});

const detach = box.attach(player);  // the player you already have
box.report({ note: "It froze" });   // from your "Report a problem" button
detach();                           // when the player goes away
```

In React:

```jsx
useEffect(() => box.attach(ref.current), []);
```

| Your player | What to pass | Detail |
|---|---|---|
| Shaka Player 5.3 or later | the `shaka.Player` | Full |
| `<video>` | the element | Basic: state, saved seconds, quality, errors |
| hls.js 1.7 | the `Hls` object | Full |

For Shaka and hls.js, attach **before** `player.load()` or `hls.loadSource()`, so that the first requests are written down too.

## Options

| Option | Meaning |
|---|---|
| `mode: "on-demand"` | The default. Nothing leaves the device until you call `report()` |
| `mode: "automatic"` | Also saves a report after a serious error or an 8-second freeze, five a day at most. Needs a `server` |
| `mode: "off"` | Records nothing |
| `server` | Address of [your own server](https://github.com/Bhawukp/playback-blackbox/tree/main/apps/server). There is no default, so nothing is ever sent to us |
| `key` | Your public key. It can only add reports, so it may be in your website's code |

## Sending

`await box.report()` is done when the report is safe on the device. Sending goes on behind the scenes: if the internet or the server fails, it
tries again, also on the viewer's next visit within a week. The server stores each report once.

**One viewer with trouble?** Make a link in the inbox, such as `your-site.com/watch?blackbox=K7P2XM`. The device that opens it acts as
`automatic` for 48 hours. On a TV, let the viewer type the code, then reload with it: `location.search = "?blackbox=" + code`. The page that opens
must call `createBlackbox`. It never overrules `mode: "off"`.

If your site has a Content Security Policy, add your server to `connect-src`.

## What it writes down

Notes from the last five minutes: what the player was doing, seconds saved ahead, quality, each download and whether it
worked, errors, and the type of device. They survive a reload or a crash of the tab.

It never writes down the video, the sound, the screen, cookies, licence contents, or the secret parts of web addresses.

## Good to know

- It never throws into your code. If something goes wrong inside, it warns once in the console.
- One box follows one player at a time. Use two boxes for two players.
- When `player.load()` fails, Shaka tells only your code, not us. The failed requests are in the report, but the final
  error isn't.
- For old TV browsers or a plain `<script>`, use `dist/legacy.js`. It adds one global, `PlaybackBlackbox`.

## Read a report

Drop the file on the website's report page (`/r`). It is read in the browser and isn't uploaded. Or read it in code:

```js
import { readReport } from "playback-blackbox/format";

const { header, notes, problems } = await readReport(file);
```

A report can come from anyone. Show what is in it as plain text only.
