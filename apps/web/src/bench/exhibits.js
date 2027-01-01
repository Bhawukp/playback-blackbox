import { startLive, startLocked, startShaka, startVideo } from "./players";

const SAVED = "The picture keeps moving until the saved seconds run out.";

/* Everything we can break, for the home page and the Bug Zoo. "first" means: broken before the film starts. */
export const EXHIBITS = {
  missing: { film: startShaka, fault: "missing", name: "A piece of the film is missing", short: "Delete pieces of the video", sees: "The picture freezes, always at the same place.", does: `The next pieces now answer “not found”. ${SAVED}` },
  slow: { film: startShaka, fault: "slow", name: "The internet is too slow", short: "Slow down the internet", sees: "It plays, stops, plays and stops again.", does: `New pieces now arrive much too slowly. ${SAVED}` },
  offline: { film: startShaka, fault: "offline", name: "The internet goes away", short: "Cut the internet", sees: "It plays for a while, and then nothing.", does: `Nothing gets through any more. ${SAVED}` },
  stale: { film: startLive, fault: "stale", name: "A live channel gets stuck", sees: "The match stands still, but every other video works.", does: `The channel’s list of pieces still arrives, but nothing new is on it. ${SAVED}` },
  licence: { film: startLocked, fault: "licence", first: true, name: "The copy protection says no", sees: "The film never starts.", does: "The licence server refuses, so the film can’t begin." },
  plain: { film: startVideo, fault: "slow", name: "Slow internet in a plain <video>", sees: "It plays and stops. The browser gives fewer clues here than a player library.", does: `The file now arrives much too slowly. ${SAVED}` },
  healthy: { film: startShaka, fault: null, name: "Nothing is wrong", sees: "The film plays. A good tool must not invent a problem.", does: "We leave this one alone. Report it whenever you like." },
};
