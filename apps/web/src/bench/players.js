/* The players a customer might already have. None of them knows about Black Box. */

async function shakaPlayer(video, address, start, config) {
  const { default: shaka } = await import("shaka-player");
  shaka.polyfill.installAll();
  const player = new shaka.Player();
  await player.attach(video);
  player.configure({
    streaming: { bufferingGoal: 8, rebufferingGoal: 1, retryParameters: { maxAttempts: 3, baseDelay: 400, backoffFactor: 1.5, fuzzFactor: 0 } },
    ...config,
  });
  return {
    player,
    // The made-up token shows that secrets in addresses never reach a report.
    play: () => player.load(`${address}?token=demo-secret`, start),
    stop: () => player.destroy(),
  };
}

// Six seconds in, to skip the dark title card
export const startShaka = (video) => shakaPlayer(video, "/film/main.m3u8", 6);
export const startLive = (video) => shakaPlayer(video, `/film/live/${Date.now()}/main.m3u8`, null);
export const startLocked = (video) =>
  shakaPlayer(video, "/film/locked/main.mpd", 0, {
    drm: { servers: { "org.w3.clearkey": "/film/licence?token=demo-secret" }, retryParameters: { maxAttempts: 2, baseDelay: 400 } },
  });

export async function startVideo(video) {
  return {
    player: video,
    play: async () => {
      video.src = "/film/film.mp4?token=demo-secret";
    },
    stop: async () => {
      video.removeAttribute("src");
      video.load();
    },
  };
}
