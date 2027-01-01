"use client";

import { useMemo, useState } from "react";
import { clock, plain } from "./words";
import styles from "./report.module.css";

const failed = (n) => n.k === "net" && Boolean(n.err || n.status >= 400);
const FILTERS = {
  events: ["Without the readings", (n) => n.k !== "sample" && n.k !== "stats"],
  problems: ["Problems", (n) => failed(n) || ["error", "gaveup", "stalled", "gap"].includes(n.k) || ["error", "buffering"].includes(n.s) || n.a === "offline"],
  downloads: ["Downloads", (n) => ["net", "gaveup", "waiting"].includes(n.k)],
  all: ["Everything", () => true],
};
const PAGE = 100;

/** The third layer: exactly what was written down, for developers. */
export default function Notes({ report, begin }) {
  const [filter, setFilter] = useState("events");
  const [count, setCount] = useState(PAGE);
  const [open, setOpen] = useState(false); // closed notes cost nothing
  const found = useMemo(() => report.notes.filter(FILTERS[filter][1]), [report, filter]);
  const { problems } = report;

  return (
    <details className={styles.full} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <h2>The full notes</h2>
        <span>{report.notes.length} lines, for developers</span>
      </summary>
      {problems.length > 0 && (
        <p className={styles.problem}>
          {problems.length === 1 ? "One line was damaged and left out: " : `${problems.length} lines were damaged and left out. The first one: `}
          {plain(problems[0], 120)}
        </p>
      )}
      <div className={styles.buttons} role="group" aria-label="Which notes to show">
        {Object.entries(FILTERS).map(([id, [label]]) => (
          <button
            key={id}
            className={styles.line}
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              setCount(PAGE);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p role="status">
        {found.length ? `Showing ${Math.min(count, found.length)} of ${found.length}` : "There are no notes of this kind."}
      </p>
      <ol className={styles.lines}>
        {(open ? found.slice(0, count) : []).map(({ t, k, ...rest }, i) => (
          <li key={i} data-bad={failed({ k, ...rest }) || k === "error" || undefined}>
            <time>{t < begin ? "Earlier" : clock(t - begin)}</time>
            <b>{plain(k, 30)}</b>
            <code>{plain(JSON.stringify(rest), 600)}</code>
          </li>
        ))}
      </ol>
      {found.length > count && (
        <button className={styles.line} onClick={() => setCount(count + PAGE * 2)}>
          Show more
        </button>
      )}
    </details>
  );
}
