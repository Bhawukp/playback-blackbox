# playback-blackbox

A flight recorder for web video players. When a viewer has a problem, you find out what went wrong and how to fix it.

**Not released yet.** The recorder is being built in Phase 1 of the [plan](../../PLAN.md). This is how it will work:

```js
import { createBlackbox } from "playback-blackbox";

const box = createBlackbox({ server: "https://blackbox.your-site.com", key: "YOUR_PROJECT_KEY" });

const detach = box.attach(player); // the Shaka player, Hls object or <video> you already have
box.report();                      // from your "Report a problem" button
```

- You keep your own player. This package doesn't include, import or replace one.
- Videos are never copied. A report is a small text file about what the player did.
- Reports go to your own server. There is no default address.
