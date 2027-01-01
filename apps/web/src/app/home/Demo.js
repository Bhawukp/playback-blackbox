"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Screen, { Credit } from "../../bench/Screen";
import { EXHIBITS } from "../../bench/exhibits";
import { useBench } from "../../bench/useBench";
import { fetchReport, reportLink } from "../../lib/server";
import styles from "./demo.module.css";

const STEPS = ["Watch", "Break it", "Report it", "Read the report"];
const CHOICES = ["missing", "slow", "offline"];

/* First the visitor is the viewer, and then the developer. Everything is real, and nothing leaves the browser. */
export default function Demo() {
  const bench = useBench();
  const { status, fault, frozen, saved, start, breakIt } = bench;
  const [answer, setAnswer] = useState(null); // { title, why, fix, checks, link }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const section = useRef(null);
  const result = useRef(null);

  // The film and its player are only loaded when somebody comes near.
  useEffect(() => {
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        start(EXHIBITS.healthy);
      },
      { rootMargin: "200px" },
    );
    near.observe(section.current);
    return () => near.disconnect();
  }, [start]);

  useEffect(() => {
    if (answer) result.current.focus({ preventScroll: innerWidth > 860 });
  }, [answer]);

  const again = () => {
    setAnswer(null);
    setProblem(null);
    start(EXHIBITS.healthy);
  };

  const report = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const address = await bench.report();
      const [{ readReport }, { diagnose, tellStory }, words] = await Promise.all([import("playback-blackbox/format"), import("diagnose"), import("../r/words")]);
      const { notes } = await readReport(await fetchReport(address));
      const story = tellStory(notes);
      const diagnosis = diagnose(notes, story);
      setAnswer({ ...words.answer(story, diagnosis), known: Boolean(diagnosis.cause), checks: diagnosis.cause?.checks ?? [], link: reportLink(address) });
      bench.video.current.pause();
    } catch (error) {
      setProblem(error.message);
    }
    setBusy(false);
  };

  const step = answer ? 3 : frozen ? 2 : status === "playing" ? 1 : 0;
  let title = "Loading the film";
  let text = "One moment.";
  if (answer) [title, text] = ["Now you’re the developer", "This is what you receive. The report isn’t told which button you pressed."];
  else if (status === "failed") [title, text] = ["The film couldn’t start", "Try a recent version of Chrome or Edge, or look at the example report."];
  else if (frozen) [title, text] = ["The film froze. Report it", "Press “Report a problem” on the film, as a viewer would."];
  else if (fault) [title, text] = ["It’s broken, but it still plays", Object.values(EXHIBITS).find((e) => e.fault === fault).does];
  else if (status === "blocked") [title, text] = ["Ready", "Press play to begin."];
  else if (status === "playing") [title, text] = ["The film is playing. Break it", "Choose a problem that happens to real viewers."];

  return (
    <div ref={section}>
      <ol className={styles.steps}>
        {STEPS.map((name, i) => (
          <li key={name} data-is={i < step ? "done" : i === step ? "now" : "later"} aria-current={i === step ? "step" : undefined}>
            {name}
          </li>
        ))}
      </ol>
      <div className={styles.columns}>
        <div>
          <Screen bench={answer ? { ...bench, frozen: false } : bench} onReport={report} busy={busy} poster="/story/poster.webp" />
          <Credit />
        </div>
        {answer ? (
          <div className={styles.answer}>
            <h3 ref={result} tabIndex={-1}>
              {answer.title}
            </h3>
            <p>{answer.why}</p>
            {answer.fix && (
              <p className={styles.fix}>
                <b>{answer.known ? "How to fix it" : "What to try"}</b>
                {answer.fix}
              </p>
            )}
            {answer.checks.length > 0 && (
              <p className={styles.agree}>
                {answer.checks.filter((c) => c.ok).length} of {answer.checks.length} checks agree.
              </p>
            )}
            <div className={styles.buttons}>
              <Link href={answer.link}>Open the full report</Link>
              <button onClick={again}>Break it another way</button>
            </div>
          </div>
        ) : (
          <div className={styles.guide}>
            <div aria-live="polite">
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
            {!fault && (
              <div className={styles.choices}>
                {CHOICES.map((id) => (
                  <button key={id} disabled={status !== "playing"} onClick={() => breakIt(EXHIBITS[id].fault)}>
                    {EXHIBITS[id].short}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.meter}>
              <p>
                Saved ahead <b>{saved.toFixed(1)} s</b>
              </p>
              <div>
                <i style={{ transform: `scaleX(${Math.min(1, saved / 10)})` }} data-low={saved < 1.5 && Boolean(fault)} />
              </div>
              <small>A player downloads a few seconds ahead. When this reaches zero, the picture freezes.</small>
            </div>
            {problem && <p role="alert">{problem}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
