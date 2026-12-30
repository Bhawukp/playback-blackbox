import { clock } from "./words";
import styles from "./report.module.css";

const LABELS = {
  loading: "Loading",
  playing: "Playing",
  paused: "Paused by the viewer",
  frozen: "Frozen",
  jumping: "Loading after a jump",
  ended: "The end",
  error: "Stopped with an error",
  none: "Nothing was recorded here",
};

/* A made-up film: hills that move only while the real picture moved. */
const HILLS = [
  { speed: 14, d: "M0 128 Q80 74 160 128 T320 128 T480 128 T640 128 V180 H0Z", fill: "#1d565f" },
  { speed: 34, d: "M0 150 Q40 116 80 150 T160 150 T240 150 T320 150 T400 150 T480 150 T560 150 T640 150 V180 H0Z", fill: "#0b3339" },
];

/** What the viewer saw at the chosen moment, drawn from the notes. */
export default function Screen({ view, said, ref }) {
  const { is, pos, buf, res, picture } = view;
  return (
    <figure ref={ref} className={styles.screen}>
      <figcaption>
        <h2>What the viewer saw</h2>
      </figcaption>
      <div className={styles.glass} data-is={is}>
        {picture && (
          <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <rect width="320" height="180" fill="#8fd5dc" />
            <circle cx="236" cy="56" r="24" fill="#effbfb" />
            {HILLS.map(({ speed, d, fill }) => (
              <path key={speed} d={d} fill={fill} transform={`translate(${-((pos * speed) % 320)} 0)`} />
            ))}
          </svg>
        )}
        <p className={styles.sight}>
          <Mark is={is} />
          {LABELS[is]}
        </p>
      </div>
      {is !== "none" && (
        <dl className={styles.dials}>
          <div>
            <dt>Film time</dt>
            <dd>{clock(pos * 1000)}</dd>
          </div>
          <div>
            <dt>Saved ahead</dt>
            <dd>{buf.toFixed(1)} s</dd>
          </div>
          <div>
            <dt>Quality</dt>
            <dd>{res ? `${res}p` : "Unknown"}</dd>
          </div>
        </dl>
      )}
      <p className={styles.small}>This is a drawing made from the notes. The video itself is never recorded.</p>
      {said && (
        <p className={styles.said}>
          The viewer said: <q>{said}</q>
        </p>
      )}
    </figure>
  );
}

/** A shape for each state, so that colour is never the only sign. */
function Mark({ is }) {
  const shapes = {
    playing: <path d="M6 4l13 8-13 8z" />,
    paused: <path d="M5 4h5v16H5zM14 4h5v16h-5z" />,
    ended: <path d="M4 4h16v16H4z" />,
    frozen: <path d="M12 2l10 18H2zM11 8v6h2V8zM11 16v2h2v-2z" fillRule="evenodd" />,
    error: <path d="M12 2l10 18H2zM11 8v6h2V8zM11 16v2h2v-2z" fillRule="evenodd" />,
  };
  return (
    <svg className={styles.mark} viewBox="0 0 24 24" aria-hidden="true">
      {shapes[is] ?? <path d="M3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4z" />}
    </svg>
  );
}
