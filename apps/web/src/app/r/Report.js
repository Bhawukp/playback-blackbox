"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { lookAt, tellStory } from "diagnose";
import Notes from "./Notes";
import Screen from "./Screen";
import Timeline from "./Timeline";
import { clock, plain, setup, ticket } from "./words";
import styles from "./report.module.css";

const TONES = { bad: "Problem", good: "Better", plain: "" };

export default function Report({ report, name }) {
  const story = useMemo(() => tellStory(report.notes), [report]);
  const [moment, setMoment] = useState(story.focus);
  const [copied, setCopied] = useState("");
  const title = useRef(null);
  const screen = useRef(null);
  const viewer = plain(report.header.trigger.note, 1000);

  // Screen readers continue from the answer, not from the button that has just disappeared.
  useEffect(() => title.current.focus({ preventScroll: true }), []);

  // On a phone the screen is far above this list, so bring it back into view.
  const show = (t) => {
    setMoment(t);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    screen.current.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  };

  const copy = async (what, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${what} copied`);
    } catch {
      setCopied("Your browser didn’t allow copying. Allow clipboard access and try again.");
    }
  };

  return (
    <>
      <p className={styles.small}>
        {name ? plain(name, 80) : "An example: a real recording from our test page, where we deleted pieces of the video."}
      </p>

      <div className={styles.head}>
        <section className={styles.answer} data-trouble={story.trouble} aria-labelledby="answer">
          <h1 id="answer" ref={title} tabIndex={-1}>
            {story.headline}
          </h1>
          <p>{story.detail}</p>
          {viewer && (
            <p className={styles.said}>
              The viewer said: <q>{viewer}</q>
            </p>
          )}
          <div className={styles.buttons}>
            <button onClick={() => copy("Bug ticket", ticket(report, story))}>Copy as a bug ticket</button>
            <button onClick={() => copy("Full notes", [report.header, ...report.notes].map((line) => JSON.stringify(line)).join("\n"))}>
              Copy the full notes
            </button>
          </div>
          <p role="status" className={styles.copied}>
            {copied}
          </p>
        </section>
        <Screen ref={screen} view={lookAt(story, moment)} />
      </div>

      <Timeline story={story} moment={moment} setMoment={setMoment} />

      <div className={styles.pair}>
        <section aria-labelledby="happened">
          <h2 id="happened">What happened</h2>
          <p>Choose a line to see the screen at that moment.</p>
          <ol className={styles.moments}>
            {story.moments.map((m, i) => (
              <li key={i} data-tone={m.tone}>
                <button disabled={m.earlier} onClick={() => show(m.t)} aria-current={!m.earlier && m.t === moment ? "true" : undefined}>
                  <time>{m.earlier ? "Earlier" : clock(m.t - story.begin)}</time>
                  <span>
                    {TONES[m.tone] && <span className={styles.hidden}>{TONES[m.tone]}: </span>}
                    {m.text}
                    {m.times > 1 && `, ${m.times} times`}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="setup">
          <h2 id="setup">The viewer’s setup</h2>
          <dl className={styles.facts}>
            {setup(report.header).map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <Notes report={report} begin={story.begin} />
    </>
  );
}
