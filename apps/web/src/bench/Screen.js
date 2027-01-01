"use client";

import styles from "./bench.module.css";

/* The viewer's screen: the film, and what the viewer can do when it stops. */
export default function Screen({ bench, onReport, busy, poster }) {
  const { status, frozen, count, video, play } = bench;
  return (
    <div className={styles.screen}>
      {/* A fresh element for every run, as a customer's app would do. */}
      <video key={count} ref={video} muted playsInline preload="none" poster={poster} />
      {(status === "loading" || status === "blocked" || frozen) && (
        <div className={styles.over}>
          {status === "blocked" ? (
            <button className={styles.main} onClick={play}>
              Play the video
            </button>
          ) : (
            <i className={styles.spin} aria-hidden="true" />
          )}
          {frozen && (
            <button className={styles.main} onClick={onReport} disabled={busy}>
              {busy ? "Sending the report" : "Report a problem"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Credit() {
  return (
    <p className={styles.credit}>
      “Spring” by <a href="https://studio.blender.org/films/spring/">Blender Foundation</a>, CC BY 4.0. Cropped and shortened.
    </p>
  );
}
