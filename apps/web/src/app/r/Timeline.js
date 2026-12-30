"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { duration, lookAt } from "diagnose";
import { clock } from "./words";
import styles from "./report.module.css";

const NAMES = {
  loading: "Loading",
  playing: "Playing",
  paused: "Paused",
  frozen: "Frozen",
  jumping: "Jump",
  ended: "Ended",
  error: "Error",
  none: "No notes",
};
const BEFORE = 30_000;
const AFTER = 15_000;
const RUN_UP = 8_000; // "Play" starts this long before the trouble
const SPEEDS = [1, 2, 4];

export default function Timeline({ story, moment, setMoment }) {
  const { begin, end, focus } = story;
  const long = end - begin > (BEFORE + AFTER) * 1.3;
  const [near, setNear] = useState(long);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const box = useRef(null);

  // A moment outside the close-up opens the whole recording.
  const inside = moment >= focus - BEFORE && moment <= focus + AFTER;
  const close = near && inside;
  const from = close ? Math.max(begin, focus - BEFORE) : begin;
  const to = close ? Math.min(end, focus + AFTER) : end;

  const now = useRef(moment);
  useEffect(() => {
    now.current = moment;
  }, [moment]);

  useEffect(() => {
    if (!playing) return;
    let before = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const next = Math.min(to, now.current + Math.max(0, time - before) * speed);
      before = time;
      now.current = next;
      setMoment(next);
      if (next >= to) setPlaying(false);
      else frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, to, setMoment]);

  const play = () => {
    // From the end, or from the trouble itself, there is nothing left to watch. Start a little earlier.
    if (!playing && (moment >= to || moment === focus)) {
      now.current = Math.max(from, focus - RUN_UP);
      setMoment(now.current);
    }
    setPlaying(!playing);
  };
  const go = (t) => {
    setPlaying(false);
    setMoment(Math.min(to, Math.max(from, t)));
  };
  const point = (event) => {
    if (event.type === "pointermove" && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    const { left, width } = box.current.getBoundingClientRect();
    go(from + ((event.clientX - left) / width) * (to - from));
  };

  const view = lookAt(story, moment);
  const at = `${((moment - from) / (to - from)) * 100}%`;

  return (
    <section className={styles.timeline} aria-labelledby="timeline">
      <div className={styles.bar}>
        <h2 id="timeline">Second by second</h2>
        <div className={styles.buttons}>
          <button className={styles.solid} onClick={play}>
            {playing ? "Pause" : "Play the notes"}
          </button>
          <button className={styles.line} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label={`Speed: ${speed} times`}>
            {speed}×
          </button>
          {long && (
            <button
              className={styles.line}
              onClick={() => {
                setPlaying(false);
                if (!close) setMoment(focus);
                setNear(!close);
              }}
            >
              {close ? "Show the whole recording" : "Show only the problem"}
            </button>
          )}
        </div>
      </div>

      <div className={styles.lanes}>
        <div className={styles.names} aria-hidden="true">
          <span>Picture</span>
          <span>Saved ahead</span>
          <span>Downloads</span>
          <span>Quality</span>
        </div>
        <div className={styles.plot} ref={box} onPointerDown={point} onPointerMove={point}>
          <Lanes story={story} from={from} to={to} />
          <div className={styles.needle} style={{ left: at }} aria-hidden="true">
            <span data-side={moment > (from + to) / 2 ? "left" : "right"}>{clock(moment - begin)}</span>
          </div>
        </div>
        <input
          className={styles.slider}
          type="range"
          aria-label="Moment in the recording"
          aria-valuetext={`${clock(moment - begin)}, ${NAMES[view.is].toLowerCase()}, ${view.buf.toFixed(1)} seconds saved ahead`}
          min={from}
          max={to}
          step={Math.max(100, Math.round((to - from) / 400))}
          value={moment}
          onChange={(event) => go(Number(event.target.value))}
        />
        <div className={styles.ends} aria-hidden="true">
          <span>{clock(from - begin)}</span>
          <span>{clock(to - begin)}</span>
        </div>
      </div>

      <ul className={styles.legend}>
        <li data-kind="ok">Short bar: a piece arrived</li>
        <li data-kind="bad">Tall bar: a download failed</li>
      </ul>
    </section>
  );
}

/** Redrawn only when the visible part changes, not sixty times a second while playing. */
function Lanes({ story, from, to }) {
  const { spans, saved, most, arrived, failed, steps } = useMemo(() => {
    const x = (t) => Math.round(((Math.min(to, Math.max(from, t)) - from) / (to - from)) * 2000) / 2;
    const shown = (a, b) => b >= from && a <= to;

    const readings = story.readings.filter((r) => shown(r.t - 600, r.t + 600));
    const most = Math.max(10, readings.reduce((max, r) => Math.max(max, r.buf), 0));
    let saved = "";
    let last = null;
    for (const r of readings) {
      const y = (60 - (r.buf / most) * 56).toFixed(1);
      // A hole in the notes is a hole in the drawing.
      if (!last || r.t - last.t > 5000) saved += `${last ? `V60Z` : ""}M${x(r.t)} 60V${y}`;
      else saved += `L${x(r.t)} ${y}`;
      last = r;
    }
    if (last) saved += "V60Z";

    const bars = (ok) => {
      const seen = new Set();
      for (const d of story.downloads) if (d.ok === ok && shown(d.from, d.to)) seen.add(`M${x(d.from)} ${ok ? 26 : 4}h${Math.max(3, x(d.to) - x(d.from))}V44h${-Math.max(3, x(d.to) - x(d.from))}z`);
      return [...seen].join("");
    };

    const steps = [];
    for (const r of readings) {
      const before = steps.at(-1);
      if (before?.res === r.res) before.to = r.t;
      else {
        if (before) before.to = r.t;
        steps.push({ from: r.t, to: r.t, res: r.res });
      }
    }
    return { spans: story.spans.filter((s) => shown(s.from, s.to)).slice(0, 500), saved, most, arrived: bars(true), failed: bars(false), steps: steps.slice(0, 200) };
  }, [story, from, to]);

  const place = (a, b) => {
    const left = ((Math.max(from, a) - from) / (to - from)) * 100;
    return { left: `${left}%`, width: `${((Math.min(to, b) - from) / (to - from)) * 100 - left}%` };
  };
  return (
    <>
      <div className={styles.lane}>
        <em>Picture</em>
        <div className={styles.track}>
          {spans.map((s) => (
            <span key={s.from} className={styles.span} data-is={s.is} style={place(s.from, s.to)} title={`${NAMES[s.is]}, ${duration(s.to - s.from)}`}>
              <i>{NAMES[s.is]}</i>
            </span>
          ))}
        </div>
      </div>
      <div className={styles.lane}>
        <em>Saved ahead</em>
        <div className={styles.track}>
          <svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
            <path d={saved} className={styles.saved} />
          </svg>
          <small>{Math.round(most)} s</small>
        </div>
      </div>
      <div className={styles.lane}>
        <em>Downloads</em>
        <div className={styles.track}>
          <svg viewBox="0 0 1000 48" preserveAspectRatio="none" aria-hidden="true">
            <path d={arrived} className={styles.arrived} />
            <path d={failed} className={styles.failed} />
          </svg>
        </div>
      </div>
      <div className={styles.lane}>
        <em>Quality</em>
        <div className={styles.track}>
          {steps.map((s) => (
            <span key={s.from} className={styles.step} style={place(s.from, s.to)}>
              <i>{s.res ? `${s.res}p` : "Unknown"}</i>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
