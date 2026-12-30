/* ---- fault injection: sits between Shaka and the files, like a bad CDN or network ---- */
const shaka = window.shaka;
export const net = { fault: null }; // "missing", "slow", "offline" or null
const { Error: SE, AbortableOperation: Op } = shaka.util, NE = shaka.net.NetworkingEngine;
const SLOW_BPS = 130000;
NE.registerScheme("box", (uri, req, type) => {
  const ctl = new AbortController(), media = type === NE.RequestType.SEGMENT, f = net.fault;
  const fail = (code, ...data) => new SE(SE.Severity.RECOVERABLE, SE.Category.NETWORK, code, uri, ...data);
  const wait = (ms) => new Promise((ok, no) => { const id = setTimeout(ok, ms); ctl.signal.addEventListener("abort", () => { clearTimeout(id); no(new SE(SE.Severity.CRITICAL, SE.Category.PLAYER, SE.Code.OPERATION_ABORTED)); }); });
  const go = async () => {
    const start = performance.now();
    if (f === "offline") { await wait(150); throw fail(SE.Code.HTTP_ERROR, null, type); }
    if (f === "missing" && media && !uri.includes("/au/")) { await wait(90); throw fail(SE.Code.BAD_HTTP_STATUS, 404, "", {}, type); }
    let r;
    try { r = await fetch(new URL("media/" + uri.replace("box://demo/", ""), document.baseURI), { signal: ctl.signal }); }
    catch (e) { throw ctl.signal.aborted ? new SE(SE.Severity.CRITICAL, SE.Category.PLAYER, SE.Code.OPERATION_ABORTED) : fail(SE.Code.HTTP_ERROR, e, type); }
    if (!r.ok) throw fail(SE.Code.BAD_HTTP_STATUS, r.status, "", {}, type);
    const data = await r.arrayBuffer();
    if (f === "slow" && media) await wait((data.byteLength * 8000) / SLOW_BPS);
    return { uri, originalUri: uri, data, status: 200, headers: {}, timeMs: performance.now() - start, fromCache: false };
  };
  return new Op(go(), () => { ctl.abort(); return Promise.resolve(); });
}, 3, false);
const LIST = "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:2\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MAP:URI=\"init.mp4\"\n" + Array.from({ length: 20 }, (_, i) => `#EXTINF:2.0,\n${i}.mp4\n`).join("") + "#EXT-X-ENDLIST\n";
const MASTER = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Main",DEFAULT=YES,AUTOSELECT=YES,URI="box://demo/au/list.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1600000,RESOLUTION=1280x536,CODECS="avc1.4d401f,mp4a.40.2",AUDIO="a"\nbox://demo/hi/list.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=480000,RESOLUTION=640x268,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="a"\nbox://demo/lo/list.m3u8\n';
NE.registerScheme("list", (uri, req, type) => {
  if (net.fault === "offline") return Op.failed(new SE(SE.Severity.RECOVERABLE, SE.Category.NETWORK, SE.Code.HTTP_ERROR, uri, null, type));
  return Op.completed({ uri, originalUri: uri, data: new TextEncoder().encode(uri.includes("main") ? MASTER.replace(/box:(\/\/demo\/\w+\/list)/g, "list:$1") : LIST.replace(/^(\d+\.mp4)$/gm, `box://demo/${uri.split("/")[3]}/$1`).replace("init.mp4", `box://demo/${uri.split("/")[3]}/init.mp4`)).buffer, status: 200, headers: {}, timeMs: 1 });
});

