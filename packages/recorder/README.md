# playback-blackbox

A flight recorder for web video players. When a viewer says "it froze", you find out what went wrong.

**Not released yet.** Recording works. Sending reports to a server comes later, so today a report is saved as a file.

## Use it

```js
import { createBlackbox } from "playback-blackbox";

const box = createBlackbox();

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
| hls.js | the `Hls` object | Basic for now, full later |

For Shaka, attach **before** `player.load()`, so that the first requests are written down too.

## Options

| Option | Meaning |
|---|---|
| `mode: "on-demand"` | The default. Nothing leaves the device until you call `report()` |
| `mode: "automatic"` | Also saves a report after a serious error or an 8-second freeze, five a day at most. They stay on the device until sending is ready |
| `mode: "off"` | Records nothing |
| `server`, `key` | Your own server. Not used yet |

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
