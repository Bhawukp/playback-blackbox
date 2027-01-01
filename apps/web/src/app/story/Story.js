"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import still from "../still.jpg";
import styles from "./story.module.css";

const STOPS = [
  ["top", "Playing"],
  ["pieces", "Pieces"],
  ["missing", "Missing"],
  ["frozen", "Frozen"],
  ["notes", "Notes"],
  ["cause", "Cause"],
];
const FIRST_SIGNS = ["scroll", "pointermove", "touchstart", "keydown"];

/* One real failure, told by scrolling. The words are readable first. The 3D scene starts when the visitor starts to move,
   and a still picture stands in until then, or for ever if this browser can't draw 3D. */
export default function Story({ children }) {
  const root = useRef(null);
  const canvas = useRef(null);
  const clock = useRef(null);
  const saved = useRef(null);
  const rail = useRef(null);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    // Runs up to 60 times a second, so it writes to the page directly.
    const onChange = ({ p, seconds, saved: left }) => {
      clock.current.textContent = `0:${String(Math.floor(seconds)).padStart(2, "0")}`;
      saved.current.textContent = left < 0.15 ? "0.0 s, frozen" : `${left.toFixed(1)} s`;
      rail.current.style.transform = `scaleX(${Math.min(1, (p + 0.12) / 5.12)})`;
      setStep(Math.round(p));
    };
    const begin = async () => {
      for (const sign of FIRST_SIGNS) removeEventListener(sign, begin);
      try {
        const { journey } = await import("./scene");
        if (signal.aborted) return;
        await journey({
          root: root.current,
          canvas: canvas.current,
          tags: Object.fromEntries([...root.current.querySelectorAll("[data-tag]")].map((tag) => [tag.dataset.tag, tag])),
          still: matchMedia("(prefers-reduced-motion: reduce)").matches,
          onReady: setReady,
          onChange,
          signal,
        });
      } catch (error) {
        console.info("The 3D scene can't run here, so the still picture stays.", error.message);
      }
    };
    if (scrollY > 0) begin();
    else for (const sign of FIRST_SIGNS) addEventListener(sign, begin, { passive: true, signal });
    return () => stop.abort();
  }, []);

  return (
    <div className={styles.story} ref={root} data-ready={ready}>
      <div className={styles.stage}>
        <Image src={still} alt="" preload sizes="100vw" />
        <canvas ref={canvas} aria-hidden="true" />
        <span data-tag="server" className={styles.tag} aria-hidden="true">
          Your server
        </span>
        <span data-tag="piece" className={styles.tag} aria-hidden="true">
          Piece 7, two seconds of film
        </span>
        <span data-tag="lost" className={`${styles.tag} ${styles.hot}`} aria-hidden="true">
          Piece 10 not found (404)
        </span>
        <span data-tag="box" className={`${styles.tag} ${styles.orange}`} aria-hidden="true">
          Writing it all down
        </span>
        <div className={styles.scrub}>
          <p>
            <span>
              Example film <b ref={clock}>0:08</b>
            </span>
            <span>
              Saved ahead <b ref={saved}>8.0 s</b>
            </span>
          </p>
          <div className={styles.rail}>
            <i ref={rail} />
          </div>
          <nav aria-label="The story">
            {STOPS.map(([id, name], i) => (
              <a key={id} href={`#${id}`} aria-current={i === step ? "step" : undefined}>
                {name}
              </a>
            ))}
          </nav>
        </div>
      </div>
      <div className={styles.chapters}>{children}</div>
    </div>
  );
}
