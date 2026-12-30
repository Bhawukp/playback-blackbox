const START = 6; // seconds, to skip the dark title card

/* The two players a customer might already have. Neither of them knows about Black Box. */

export async function startShaka(video) {
  const { default: shaka } = await import("shaka-player");
  shaka.polyfill.installAll();
  const player = new shaka.Player();
  await player.attach(video);
  player.configure({
    streaming: { bufferingGoal: 8, rebufferingGoal: 1, retryParameters: { maxAttempts: 3, baseDelay: 400, backoffFactor: 1.5, fuzzFactor: 0 } },
  });
  return {
    player,
    // The made-up token shows that secrets in addresses never reach a report.
    play: () => player.load("/film/main.m3u8?token=demo-secret", START),
    stop: () => player.destroy(),
  };
}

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
