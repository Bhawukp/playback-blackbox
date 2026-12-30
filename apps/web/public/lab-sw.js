/* A bad network for the test page. It sits between the page and the film files, and breaks real downloads on request.
   It only works on /lab, and stores nothing. */
let fault = null; // "missing", "slow", "offline" or null
const SLOW = 12_000; // bytes a second
const NORMAL = 120_000; // for the single-file film, so that it isn't finished before you can break it

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  fault = event.data.fault;
  event.ports[0]?.postMessage("ok");
});

self.addEventListener("fetch", (event) => {
  const { pathname } = new URL(event.request.url);
  if (!pathname.startsWith("/film/")) return;
  if (fault === "offline") event.respondWith(Response.error());
  else if (pathname.endsWith("/film.mp4")) event.respondWith(paced(event.request.url, () => (fault === "slow" ? SLOW : NORMAL)));
  else if (fault === "missing" && /\/(hi|lo)\/\d+\.mp4$/.test(pathname)) event.respondWith(new Response("Not found", { status: 404 }));
  else if (fault === "slow" && /\/\d+\.mp4$/.test(pathname)) event.respondWith(paced(event.request.url, () => SLOW));
});

/* Hands a file over at a chosen speed. Going offline halfway cuts the connection. */
async function paced(url, speed) {
  const response = await fetch(url);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let sent = 0;
  const body = new ReadableStream({
    async pull(controller) {
      await new Promise((ok) => setTimeout(ok, 100));
      if (fault === "offline") return controller.error(new Error("offline"));
      const end = Math.min(bytes.length, sent + Math.round(speed() / 10));
      controller.enqueue(bytes.slice(sent, end));
      sent = end;
      if (sent >= bytes.length) controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "video/mp4", "content-length": String(bytes.length) } });
}
