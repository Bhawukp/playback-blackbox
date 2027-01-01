/* A bad network for the demos. It sits between the page and the film files, and breaks real downloads on request.
   It also plays the part of a live channel, a licence server, and a Black Box server that never leaves this browser.
   Everything else on the website passes it untouched. */
const faults = new Map(); // for each open page: { fault, since }. A fault is "missing", "slow", "offline", "stale" or "licence"
const SLOW = 12_000; // bytes a second
const NORMAL = 120_000; // for the single-file film, so that it isn't finished before you can break it
const PIECE_MS = 2000;
const PIECES = 20;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  // The page repeats this now and then, because the browser may stop and restart us at any time.
  const { fault, since } = event.data;
  if (fault) faults.set(event.source.id, { fault, since });
  else faults.delete(event.source.id);
  event.ports[0]?.postMessage("ok");
});

self.addEventListener("fetch", (event) => {
  const { origin, pathname } = new URL(event.request.url);
  if (origin !== location.origin) return;
  if (pathname.startsWith("/demo-server/")) return event.respondWith(server(event, pathname));
  if (!pathname.startsWith("/film/")) return;
  const now = () => faults.get(event.clientId) ?? {};
  const { fault, since } = now();
  const live = /^\/film\/live\/(\d+)\/(?:(hi|lo|au)\/)?(\w+)\.(m3u8|mp4)$/.exec(pathname);
  if (fault === "offline") event.respondWith(Response.error());
  else if (pathname === "/film/licence") event.respondWith(licence(fault));
  else if (live) event.respondWith(channel(live, fault === "stale" ? since : Date.now()));
  else if (pathname.endsWith("/film.mp4")) event.respondWith(paced(event.request.url, now, () => (now().fault === "slow" ? SLOW : NORMAL)));
  else if (fault === "missing" && /\/(hi|lo)\/\d+\.mp4$/.test(pathname)) event.respondWith(new Response("Not found", { status: 404 }));
  else if (fault === "slow" && /\/\d+\.mp4$/.test(pathname)) event.respondWith(paced(event.request.url, now, () => SLOW));
});

/* Black Box sends its reports here as it would to a real server. They stay in this browser, and only the last few are kept. */
async function server(event, pathname) {
  const reports = await caches.open("demo-reports");
  if (event.request.method === "GET") return (await reports.match(pathname)) ?? new Response("Not found", { status: 404 });
  if (event.request.method !== "POST" || pathname !== "/demo-server/v1/reports") return new Response("Not allowed", { status: 405 });
  const share = event.request.headers.get("X-Blackbox-Id");
  if (!/^[\w-]{8,64}$/.test(share)) return new Response("Not allowed", { status: 400 });
  const address = `${pathname}/${share}`;
  await reports.put(address, new Response(await event.request.arrayBuffer(), { headers: { "content-type": "application/octet-stream" } }));
  for (const old of (await reports.keys()).slice(0, -20)) await reports.delete(old);
  (await self.clients.get(event.clientId))?.postMessage({ report: address });
  return Response.json({ share }, { status: 201 });
}

/* The key is public on purpose. A real licence server would check who is asking. */
function licence(fault) {
  if (fault === "licence") return new Response("Not allowed", { status: 403 });
  const keys = [{ kty: "oct", kid: "ABEiM0RVZneImaq7zN3u_w", k: "Dw4NDAsKCQgHBgUEAwIBAA" }];
  return Response.json({ keys, type: "temporary" });
}

/* A live channel that repeats the film. The address holds the moment it started, so that nothing has to be remembered. */
async function channel([, started, lane, name, kind], now) {
  // A copy hides where the file really came from. Otherwise the player would follow it out of the channel.
  const copy = async (address) => new Response((await fetch(address)).body);
  if (kind === "mp4") return copy(`/film/${lane}/${name === "init" ? "init" : Number(name) % PIECES}.mp4`);
  if (!lane) return copy("/film/main.m3u8");
  // When the channel is stuck, its clock stands still: the list arrives, but nothing new is on it.
  const last = 10 + Math.floor((now - Number(started)) / PIECE_MS);
  const first = last - 7;
  const lines = ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-TARGETDURATION:2", `#EXT-X-MEDIA-SEQUENCE:${first}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${Math.floor((first - 1) / PIECES)}`, '#EXT-X-MAP:URI="init.mp4"'];
  for (let i = first; i <= last; i++) {
    if (i % PIECES === 0) lines.push("#EXT-X-DISCONTINUITY");
    lines.push(`#EXT-X-PROGRAM-DATE-TIME:${new Date(Number(started) + (i - 10) * PIECE_MS).toISOString()}`, "#EXTINF:2.0,", `${i}.mp4`);
  }
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "application/vnd.apple.mpegurl" } });
}

/* Hands a file over at a chosen speed. Going offline halfway cuts the connection. */
async function paced(url, now, speed) {
  const response = await fetch(url);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let sent = 0;
  const body = new ReadableStream({
    async pull(controller) {
      await new Promise((ok) => setTimeout(ok, 100));
      if (now().fault === "offline") return controller.error(new Error("offline"));
      const end = Math.min(bytes.length, sent + Math.round(speed() / 10));
      controller.enqueue(bytes.slice(sent, end));
      sent = end;
      if (sent >= bytes.length) controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "video/mp4", "content-length": String(bytes.length) } });
}
