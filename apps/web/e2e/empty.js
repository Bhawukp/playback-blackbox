// An empty page with only our package on it, from a script tag.
import { fileURLToPath } from "node:url";

export const path = fileURLToPath(new URL("../../../packages/recorder/dist/legacy.js", import.meta.url));

export async function openEmpty(page, query = "") {
  await page.route(/\/empty(\?|$)/, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Empty</title>" }));
  await page.goto("/empty" + query);
  await addPackage(page);
}

/** Puts the package, a pretend player and a way to look into the storage on the page that is open. */
export async function addPackage(page) {
  await page.addScriptTag({ path });
  await page.evaluate(() => {
    window.fakePlayer = () =>
      Object.assign(new EventTarget(), { getMediaElement: () => null, getStats: () => ({}), isBuffering: () => false, isLive: () => false });
    window.readStore = async (name) => {
      // Opening a database that isn't there would create it, empty.
      if (!(await indexedDB.databases()).some((db) => db.name === "playback-blackbox")) return [];
      return new Promise((ok) => {
        const request = indexedDB.open("playback-blackbox");
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => (db.close(), ok(all.result));
        };
      });
    };
  });
}
