"use client";

import { useState } from "react";
import { readReport } from "playback-blackbox/format";
import styles from "./lab.module.css";

const time = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/* A first look at a report file. The real report page comes in Phase 2. */
export default function ReportCheck() {
  const [result, setResult] = useState(null);

  const open = async (file) => {
    if (!file) return;
    try {
      setResult({ name: file.name, size: file.size, report: await readReport(file) });
    } catch (error) {
      setResult({ name: file.name, error: error.message });
    }
  };

  const report = result?.report;
  return (
    <section
      className={styles.check}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        open(event.dataTransfer.files[0]);
      }}
    >
      <h2>Check the file</h2>
      <p>Your browser saved a file ending in “.blackbox”. Drop it here, or choose it.</p>
      <input
        type="file"
        aria-label="Report file"
        accept=".blackbox"
        onChange={(event) => {
          open(event.target.files[0]);
          event.target.value = "";
        }}
      />
      <div aria-live="polite">
        {result?.error && <p className={styles.bad}>{result.error}</p>}
        {report && (
          <>
            <p className={report.problems.length ? styles.bad : styles.good}>
              {report.problems.length ? `${report.problems.length} lines in this report are damaged` : "This is a valid report"}
            </p>
            <dl className={styles.facts}>
              <div>
                <dt>Player</dt>
                <dd>
                  {report.header.player?.name ?? "None"} {report.header.player?.version}
                </dd>
              </div>
              <div>
                <dt>Notes</dt>
                <dd>{report.notes.length}</dd>
              </div>
              <div>
                <dt>File size</dt>
                <dd>{(result.size / 1024).toFixed(1)} KB</dd>
              </div>
              <div>
                <dt>Viewer said</dt>
                <dd>{report.header.trigger.note ?? "Nothing"}</dd>
              </div>
            </dl>
          </>
        )}
      </div>
      {report && (
        <>
          <h3>What it wrote down</h3>
          <p>The half-second readings are left out here, so that you can see the events.</p>
          <ol className={styles.notes} tabIndex={0} aria-label="Notes">
            {report.notes
              .filter((note) => note.k !== "sample")
              .map(({ t, k, ...rest }, i) => (
                <li key={i}>
                  <time>{time(t)}</time>
                  <b>{k}</b>
                  <span>{JSON.stringify(rest)}</span>
                </li>
              ))}
          </ol>
        </>
      )}
    </section>
  );
}
