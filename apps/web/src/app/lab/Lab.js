"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createBlackbox } from "playback-blackbox";
import { setFault, startNetwork } from "./network";
import { startShaka, startVideo } from "./players";
import styles from "./lab.module.css";

/* This is all the Black Box code a customer writes: make a box, attach the player, report. */
const box = createBlackbox();

const PLAYERS = {
  shaka: { name: "Shaka Player", start: startShaka, faults: ["missing", "slow", "offline"] },
  video: { name: "Plain <video>", start: startVideo, faults: ["slow", "offline"] },
};
const FAULTS = {
  missing: ["Delete pieces of the video", "The next pieces now answer “not found”."],
  slow: ["Slow down the internet", "New data now arrives much too slowly."],
  offline: ["Cut the internet", "Nothing gets through any more."],
};

export default function Lab() {
  const video = useRef(null);
  const [choice, setChoice] = useState("shaka");
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState("loading");
  const [fault, breakIt] = useState(null);

  useEffect(() => {
    let current = null;
    let detach = null;
    let cancelled = false;
    const element = video.current;
    (async () => {
      await startNetwork();
      await setFault(null);
      const started = await PLAYERS[choice].start(element);
      if (cancelled) return started.stop();
      current = started;
      detach = box.attach(started.player);
      await started.play();
      if (cancelled) return;
      await element.play().catch(() => {}); // the browser may want a click first; the controls are there
      setStatus("ready");
    })().catch((error) => {
      console.warn(error);
      if (!cancelled) setStatus("failed");
    });
    return () => {
      cancelled = true;
      detach?.();
      current?.stop();
    };
  }, [choice, run]);

  const restart = (next) => {
    setStatus("loading");
    breakIt(null);
    setChoice(next);
    setRun((n) => n + 1);
  };

  return (
    <main className={styles.page}>
      <h1>Break a video, get a report</h1>
      <p className={styles.lede}>
        A test page for the recorder. The video, the downloads and the failures are real. Nothing leaves this device.
      </p>

      <div className={styles.columns}>
        <div>
          <div className={styles.screen}>
            {/* A fresh element for every run, as a customer's app would do. */}
            <video key={`${choice}-${run}`} ref={video} muted playsInline controls preload="auto" />
          </div>
          <p className={styles.credit}>
            “Spring” by <a href="https://studio.blender.org/films/spring/">Blender Foundation</a>, CC BY 4.0. Cropped and
            shortened.
          </p>
        </div>

        <ol className={styles.steps}>
          <li>
            <h2>Choose a player</h2>
            <div className={styles.buttons}>
              {Object.entries(PLAYERS).map(([id, { name }]) => (
                <button key={id} aria-pressed={choice === id} onClick={() => restart(id)}>
                  {name}
                </button>
              ))}
            </div>
          </li>
          <li>
            <h2>Break it</h2>
            <div className={styles.buttons}>
              {PLAYERS[choice].faults.map((id) => (
                <button key={id} aria-pressed={fault === id} disabled={status !== "ready" || fault !== null} onClick={() => setFault(id).then(() => breakIt(id))}>
                  {FAULTS[id][0]}
                </button>
              ))}
            </div>
            <p aria-live="polite">
              {status === "loading" && "Loading the video."}
              {status === "failed" && "The video couldn’t start. Reload the page to try again."}
              {status === "ready" && !fault && "Let it play for a few seconds first."}
              {fault && `${FAULTS[fault][1]} The picture keeps moving until the saved seconds run out.`}
            </p>
          </li>
          <li>
            <h2>Report it</h2>
            <div className={styles.buttons}>
              <button className={styles.main} onClick={() => box.report({ note: "It froze" })}>
                Report a problem
              </button>
              <button onClick={() => restart(choice)}>Start again</button>
            </div>
            <p>You can report even without a freeze, or after reloading the page. The last five minutes are kept.</p>
          </li>
          <li>
            <h2>Read it</h2>
            <p>Your browser saved a file ending in “.blackbox”. Drop it on the report page.</p>
            <div className={styles.buttons}>
              <Link href="/r">Go to the report page</Link>
            </div>
          </li>
        </ol>
      </div>
    </main>
  );
}
