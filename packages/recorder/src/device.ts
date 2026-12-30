/* The facts about a device that matter for video. No location, no account, nothing that names a person. */

export function describeDevice() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string } };
  const ua = nav.userAgent;
  const plays = (codec: string) => typeof MediaSource === "function" && MediaSource.isTypeSupported(`video/mp4; codecs="${codec}"`);
  return {
    ua,
    class: /\bTV\b|SmartTV|Tizen|Web0S|webOS|BRAVIA|AFT[A-Z]|CrKey/i.test(ua) ? "tv" : /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop",
    screen: [screen.width, screen.height],
    dpr: devicePixelRatio,
    memoryGb: nav.deviceMemory ?? null,
    cores: nav.hardwareConcurrency ?? null,
    net: nav.connection?.effectiveType ?? null,
    codecs: { h264: plays("avc1.640028"), h265: plays("hvc1.1.6.L120.90"), av1: plays("av01.0.08M.08"), vp9: plays("vp09.00.40.08") },
  };
}
