"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { readReport } from "playback-blackbox/format";
import { ask, fetchReport, reportAddress, reportLink, tidyAddress } from "../../lib/server";
import { ago, group, summarise } from "./group";
import OneViewer from "./OneViewer";
import shared from "../r/report.module.css";
import styles from "./inbox.module.css";

const SAVED = "blackbox:inbox";
const AT_ONCE = 6;
const GUIDE = "https://github.com/Bhawukp/playback-blackbox/tree/main/apps/server";

const remember = (login) => {
  try {
    if (login) localStorage.setItem(SAVED, JSON.stringify(login));
    else localStorage.removeItem(SAVED);
  } catch {
    /* Storage is blocked: the key has to be typed again next time. */
  }
};
const remembered = () => {
  try {
    const { server, key } = JSON.parse(localStorage.getItem(SAVED));
    return tidyAddress(server) === server && typeof key === "string" ? { server, key } : null;
  } catch {
    return null;
  }
};

/* The server only stores reports. Reading, explaining and grouping them happens here, in the developer's browser. */
export default function Inbox() {
  const [login, setLogin] = useState(undefined); // undefined: we don't know yet. null: not signed in
  const [inbox, setInbox] = useState(null); // { reports, more, keepDays, now }
  const [progress, setProgress] = useState(null);
  const [problem, setProblem] = useState(null);
  const [message, setMessage] = useState("");
  const turn = useRef(0);

  const load = useCallback(async (who, older = null) => {
    const mine = ++turn.current;
    const current = () => mine === turn.current;
    setProblem(null);
    setProgress("Looking for reports.");
    try {
      const { reports: found, more, keepDays } = await ask(who, older ? `reports?before=${older.at(-1).at}` : "reports");
      if (!current()) return;
      remember(who);
      setLogin(who);
      const read = [];
      const queue = [...found];
      let done = 0;
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          for (let next; current() && (next = queue.shift()); ) {
            const address = reportAddress(who.server, next.share);
            try {
              read.push({ ...next, address, ...summarise(await readReport(await fetchReport(address))) });
            } catch (error) {
              read.push({ ...next, address, title: "These reports couldn’t be read", cause: "unreadable", trouble: false, place: "", device: error.message, said: "", how: "" });
            }
            if (current()) setProgress(`Reading report ${++done} of ${found.length}.`);
          }
        }),
      );
      if (!current()) return;
      setInbox({ reports: [...(older ?? []), ...read].sort((a, b) => b.at - a.at), more, keepDays, now: Date.now() });
    } catch (error) {
      if (!current()) return;
      if (error.wrongKey) {
        remember(null);
        setLogin(null);
        setInbox(null);
      } else setLogin((was) => was ?? null);
      setProblem(error.message);
    }
    setProgress(null);
  }, []);

  useEffect(() => {
    const start = async () => {
      const who = remembered();
      if (who) {
        setLogin(who);
        await load(who);
      } else setLogin(null);
    };
    start();
  }, [load]);

  // A new report appears by itself: soon after the inbox opens, and then three times a minute while it is on screen.
  const newest = inbox?.reports[0]?.share;
  const open = Boolean(inbox);
  useEffect(() => {
    if (!login || !open || progress) return;
    const look = async () => {
      if (document.hidden) return;
      const { reports } = await ask(login, "reports").catch(() => ({ reports: [] }));
      if (reports.length && reports[0].share !== newest) load(login);
    };
    const soon = setTimeout(look, 2500);
    const often = setInterval(look, 20_000);
    return () => {
      clearTimeout(soon);
      clearInterval(often);
    };
  }, [login, open, newest, progress, load]);

  const forget = () => {
    turn.current++;
    remember(null);
    setLogin(null);
    setInbox(null);
    setProgress(null);
    setProblem(null);
    setMessage("");
  };

  const remove = async (report) => {
    setMessage("");
    try {
      await ask(login, `reports/${report.share}`, "DELETE");
    } catch (error) {
      if (error.status !== 404) return setMessage(error.message); // 404: somebody else deleted it already
    }
    setInbox((was) => ({ ...was, reports: was.reports.filter((r) => r.share !== report.share) }));
    setMessage("Report deleted");
  };

  const copy = async (report) => {
    try {
      await navigator.clipboard.writeText(location.origin + reportLink(report.address));
      setMessage("Link copied. Anyone who has it can open this report.");
    } catch {
      setMessage("Your browser didn’t allow copying. Allow clipboard access and try again.");
    }
  };

  return (
    <main className={shared.page}>
      <header className={shared.top}>
        <Link href="/">Playback Black Box</Link>
        {login && (
          <button className={shared.quiet} onClick={forget}>
            Forget this key
          </button>
        )}
      </header>

      {login === null && <SignIn busy={progress} problem={problem} open={load} />}

      {login && (
        <>
          <div className={styles.head}>
            <div>
              <h1>Inbox</h1>
              <p className={styles.where}>{new URL(login.server).host}</p>
            </div>
            <button className={shared.line} disabled={Boolean(progress)} onClick={() => load(login)}>
              Check for new reports
            </button>
          </div>
          <p role="status" className={styles.status}>
            {progress ?? message}
          </p>
          {problem && (
            <p role="alert" className={shared.problem}>
              {problem}
            </p>
          )}

          {inbox && <Groups inbox={inbox} copy={copy} remove={remove} />}
          {inbox?.more && (
            <button className={shared.line} disabled={Boolean(progress)} onClick={() => load(login, inbox.reports)}>
              Load older reports
            </button>
          )}
          {inbox && <OneViewer login={login} />}
        </>
      )}
    </main>
  );
}

function SignIn({ busy, problem, open }) {
  const [wrong, setWrong] = useState(null);
  const submit = (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    const server = tidyAddress(data.get("server"));
    setWrong(server ? null : "This isn’t a web address. It looks like https://playback-blackbox.your-name.workers.dev");
    if (server) open({ server, key: data.get("key").trim() });
  };
  return (
    <div className={shared.start}>
      <h1>Open your inbox</h1>
      <p className={shared.lede}>All reports from your viewers, sorted by what went wrong.</p>
      <form className={styles.form} onSubmit={submit}>
        <label>
          Address of your server
          <input name="server" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck="false" required defaultValue={process.env.NEXT_PUBLIC_BLACKBOX_SERVER} />
        </label>
        <label>
          Admin key
          <input name="key" type="password" autoComplete="current-password" required />
        </label>
        <button className={shared.main} disabled={Boolean(busy)}>
          Open the inbox
        </button>
        <p role="status">{busy}</p>
        {(wrong ?? problem) && (
          <p role="alert" className={shared.problem}>
            {wrong ?? problem}
          </p>
        )}
      </form>
      <p className={shared.small}>
        The key stays in this browser and goes only to your server. No server yet? <a href={GUIDE}>Set one up for free</a>.
      </p>
    </div>
  );
}

function Groups({ inbox, copy, remove }) {
  if (!inbox.reports.length) {
    return (
      <div className={styles.empty}>
        <h2>No reports yet</h2>
        <p>When a viewer reports a problem, it appears here. Reports are deleted after {inbox.keepDays} days.</p>
      </div>
    );
  }
  return (
    <ul className={styles.groups}>
      {group(inbox.reports).map((g, i) => (
        <li key={g.id} data-trouble={g.trouble}>
          <details open={i === 0}>
            <summary>
              <h2>{g.title}</h2>
              <p>
                <b>{g.reports.length === 1 ? "1 report" : `${g.reports.length} reports`}</b>, {g.reports.length > 1 && "newest "}
                {ago(g.reports[0].at, inbox.now)}
              </p>
              {g.place && <p className={styles.place}>{g.place}</p>}
            </summary>
            <ul className={styles.reports}>
              {g.reports.map((report) => (
                <Row key={report.share} report={report} now={inbox.now} copy={copy} remove={remove} />
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

function Row({ report, now, copy, remove }) {
  const [sure, setSure] = useState(false);
  const what = `report from ${ago(report.at, now)}, ${report.device}`;
  return (
    <li>
      <div>
        <p className={styles.device}>{report.device}</p>
        {report.said && <p>“{report.said}”</p>}
        <p className={styles.when}>
          {report.how && `${report.how}, `}
          <time dateTime={new Date(report.at).toISOString()}>{ago(report.at, now)}</time>
        </p>
      </div>
      <div className={shared.buttons}>
        <Link className={shared.line} href={reportLink(report.address)} aria-label={`Open ${what}`}>
          Open
        </Link>
        <button className={shared.line} onClick={() => copy(report)} aria-label={`Copy link to ${what}`}>
          Copy link
        </button>
        <button className={shared.line} onClick={() => (sure ? remove(report) : setSure(true))} onBlur={() => setSure(false)} aria-label={`${sure ? "Yes, delete" : "Delete"} ${what}`}>
          {sure ? "Yes, delete" : "Delete"}
        </button>
      </div>
    </li>
  );
}
