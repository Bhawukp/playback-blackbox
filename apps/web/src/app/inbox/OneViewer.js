"use client";

import { useState } from "react";
import { ask, tidyAddress } from "../../lib/server";
import shared from "../r/report.module.css";
import styles from "./inbox.module.css";

/* For one person who keeps having trouble: their device sends reports by itself for 48 hours. */
export default function OneViewer({ login }) {
  const [made, setMade] = useState(null); // { code, link, expires }
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState(null);

  const make = async (event) => {
    event.preventDefault();
    const typed = new FormData(event.target).get("page").trim();
    setStatus("");
    setProblem(null);
    if (!tidyAddress(typed)) return setProblem("This isn’t a web address. Use the page where your viewers watch.");
    try {
      const { code, expires } = await ask(login, "codes", "POST");
      const link = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : tidyAddress(typed));
      link.searchParams.set("blackbox", code);
      setMade({ code, link: link.href, expires });
    } catch (error) {
      setProblem(error.message);
    }
  };

  const copy = () =>
    navigator.clipboard.writeText(made.link).then(
      () => setStatus("Link copied"),
      () => setStatus("Your browser didn’t allow copying. Select the link and copy it."),
    );

  return (
    <section className={styles.one} aria-labelledby="one">
      <div>
        <h2 id="one">One viewer keeps having trouble?</h2>
        <p>
          Make a link and send it to them. After they open it, their device sends a report by itself after every error or long freeze, five a
          day at most. It stops after 48 hours. Nothing changes for your other viewers.
        </p>
      </div>
      <form className={styles.form} onSubmit={make}>
        <label>
          Your page with the video
          <input name="page" type="text" inputMode="url" autoCapitalize="none" spellCheck="false" required placeholder="https://your-site.com/watch" />
        </label>
        <button className={shared.line}>Make a link</button>
        {problem && (
          <p role="alert" className={shared.problem}>
            {problem}
          </p>
        )}
        {made && (
          <div className={styles.made}>
            <p className={styles.link}>{made.link}</p>
            <button type="button" className={shared.solid} onClick={copy}>
              Copy link
            </button>
            <p>
              The code is <b>{made.code}</b>. It works until {new Date(made.expires).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.
            </p>
          </div>
        )}
        <p role="status">{status}</p>
      </form>
    </section>
  );
}
