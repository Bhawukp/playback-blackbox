"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { readReport } from "playback-blackbox/format";
import { addressFromLink, fetchReport } from "../../lib/server";
import Report from "./Report";
import styles from "./report.module.css";

const EXAMPLE = "#example";
const OWN = "Your own report. It was made in this browser and never uploaded.";

/* Opens a report in the browser: a file, or one from a link to somebody's own server. Nothing is uploaded. */
export default function Reader() {
  const [opened, setOpened] = useState(null); // { report, name, key }
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const latest = useRef(0);

  const open = useCallback(async (getFile, name) => {
    const turn = ++latest.current;
    setBusy(true);
    setProblem(null);
    let result = null;
    let message = null;
    try {
      result = await readReport(await getFile());
      if (!result.notes.length) throw new Error("This report has no notes in it.");
    } catch (error) {
      message = error.message;
    }
    if (turn !== latest.current) return; // a newer file was chosen in the meantime
    setBusy(false);
    setProblem(message);
    setOpened(message ? null : { report: result, name, key: turn });
    scrollTo(0, 0);
  }, []);

  const openFile = useCallback(
    (file) => {
      if (!file) return;
      if (location.hash) history.replaceState(null, "", location.pathname);
      open(async () => file, file.name);
    },
    [open],
  );

  const openExample = useCallback(() => {
    open(async () => {
      const answer = await fetch("/example.blackbox").catch(() => null);
      if (!answer?.ok) throw new Error("The example couldn’t be loaded. Check your connection and try again.");
      return answer.blob();
    }, null);
  }, [open]);

  useEffect(() => {
    const check = () => {
      if (location.hash === EXAMPLE) openExample();
      else if (location.hash.startsWith("#from=")) {
        const address = addressFromLink(location.hash);
        open(async () => {
          if (!address) throw new Error("This link is damaged. Ask for it again, and copy all of it.");
          return fetchReport(address);
        }, address && (address.startsWith(`${location.origin}/demo-server/`) ? OWN : `Report from ${new URL(address).host}`));
      }
    };
    check();
    addEventListener("hashchange", check);
    return () => removeEventListener("hashchange", check);
  }, [open, openExample]);

  // A file can be dropped anywhere on the page.
  useEffect(() => {
    const hasFile = (event) => event.dataTransfer?.types.includes("Files");
    const drag = (event) => {
      if (!hasFile(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const leave = (event) => event.relatedTarget === null && setOver(false);
    const drop = (event) => {
      if (!hasFile(event)) return;
      event.preventDefault();
      setOver(false);
      openFile(event.dataTransfer.files[0]);
    };
    addEventListener("dragover", drag);
    addEventListener("dragleave", leave);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", drag);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", drop);
    };
  }, [openFile]);

  const picker = (label, look) => (
    <label className={`${styles.picker} ${look}`}>
      {label}
      <input
        type="file"
        accept=".blackbox"
        onChange={(event) => {
          openFile(event.target.files[0]);
          event.target.value = "";
        }}
      />
    </label>
  );

  return (
    <main className={styles.page} data-over={over || undefined}>
      <header className={styles.top}>
        <Link href="/">Playback Black Box</Link>
        {opened?.name === OWN ? (
          <Link className={styles.line} href="/zoo">
            Break another film
          </Link>
        ) : (
          opened && picker("Open another", styles.quiet)
        )}
      </header>

      {opened ? (
        <Report key={opened.key} report={opened.report} name={opened.name} />
      ) : (
        <div className={styles.start}>
          <h1>Open a report</h1>
          <p className={styles.lede}>See what the viewer saw, when it broke, and what happened just before.</p>
          <div className={styles.drop}>
            <p className={styles.dropTitle}>{over ? "Let go to open it" : "Drop a “.blackbox” file here"}</p>
            <div className={styles.buttons}>
              {picker("Choose a file", styles.main)}
              <a
                className={styles.line}
                href={EXAMPLE}
                onClick={() => location.hash === EXAMPLE && openExample()}
              >
                See an example
              </a>
            </div>
            <p role="status">{busy && "Opening the report."}</p>
            {problem && (
              <p role="alert" className={styles.problem}>
                {problem}
              </p>
            )}
          </div>
          <p className={styles.small}>
            The file is read on this device and isn’t uploaded. No report yet?{" "}
            <Link href="/zoo">Break a film in the Bug Zoo and make one</Link>.
          </p>
        </div>
      )}
    </main>
  );
}
