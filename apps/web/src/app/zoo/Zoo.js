"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Screen, { Credit } from "../../bench/Screen";
import { EXHIBITS } from "../../bench/exhibits";
import { useBench } from "../../bench/useBench";
import { reportLink } from "../../lib/server";
import styles from "./zoo.module.css";

const HEALTHY_SECONDS = 3; // long enough to see that the film was fine

/* Pick a fault, watch it happen, report it, and read the report. With `server`, reports go to a real one, and are read in the inbox. */
export default function Zoo({ server, serverKey }) {
  const bench = useBench(server ? { server, key: serverKey } : {});
  const { status, fault, frozen, saved, exhibit, video, breakIt } = bench;
  const [chosen, choose] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const router = useRouter();
  const waiting = status === "playing" && exhibit?.fault && !fault;

  // The film plays well for a moment, and then it breaks by itself.
  useEffect(() => {
    if (!waiting) return;
    const element = video.current;
    let from = null;
    const check = () => {
      from ??= element.currentTime;
      if (element.currentTime - from >= HEALTHY_SECONDS) {
        element.removeEventListener("timeupdate", check);
        breakIt(exhibit.fault);
      }
    };
    element.addEventListener("timeupdate", check);
    return () => element.removeEventListener("timeupdate", check);
  }, [waiting, exhibit, video, breakIt]);

  const pick = (id) => {
    choose(id);
    setProblem(null);
    bench.start(EXHIBITS[id]);
    // On a phone, the film is above this list.
    video.current.parentElement.scrollIntoView({ block: "nearest" });
  };

  const report = async () => {
    setBusy(true);
    try {
      const address = await bench.report();
      router.push(address ? reportLink(address) : "/inbox");
    } catch (error) {
      setProblem(error.message);
      setBusy(false);
    }
  };

  let title = "Choose a problem";
  let text = "The film, the player and the failure are real. You will be the viewer, and then the developer who reads the report.";
  if (status === "failed") [title, text] = ["The film couldn’t start", "Try again, or use a recent version of Chrome or Edge."];
  else if (frozen) [title, text] = ["This is what the viewer sees", "Now press “Report a problem”, as a viewer would."];
  else if (fault) [title, text] = ["It’s broken now", exhibit.does];
  else if (status === "loading") [title, text] = ["Loading the film", "One moment."];
  else if (exhibit) [title, text] = exhibit.fault ? ["All is well, for now", "The film plays for a few seconds before we break it."] : ["All is well", exhibit.does];

  return (
    <div className={styles.columns}>
      <div className={styles.watch}>
        <Screen bench={bench} onReport={report} busy={busy} poster="/story/poster.webp" />
        <div className={styles.guide}>
          <div aria-live="polite">
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
          {exhibit && status !== "failed" && (
            <p className={styles.saved}>
              Saved ahead <b>{saved.toFixed(1)} s</b>
            </p>
          )}
          {status === "playing" && !frozen && (
            <button className={styles.line} onClick={report} disabled={busy}>
              {busy ? "Sending the report" : "Report a problem now"}
            </button>
          )}
          {problem && <p role="alert">{problem}</p>}
        </div>
        <Credit />
      </div>
      <ul className={styles.exhibits}>
        {Object.entries(EXHIBITS).map(([id, { name, sees }]) => (
          <li key={id}>
            <button aria-pressed={chosen === id} onClick={() => pick(id)} disabled={busy}>
              <b>{name}</b>
              <span>{sees}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
