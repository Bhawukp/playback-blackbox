"use client";

import styles from "./report.module.css";

/* A report can come from anyone. If one still manages to break the page, say so and offer a way on. */
export default function ReportError({ retry }) {
  return (
    <main className={styles.page}>
      <h1>This report couldn’t be shown</h1>
      <p className={styles.lede}>Something in the file broke the page. Your file wasn’t changed or uploaded.</p>
      <div className={styles.buttons}>
        <button className={styles.main} onClick={() => retry()}>
          Open another report
        </button>
      </div>
    </main>
  );
}
