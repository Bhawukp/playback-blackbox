import { clock, plain } from "./words";
import styles from "./report.module.css";

/** How we know: the checks behind the answer, and what it wasn't. */
export default function Evidence({ diagnosis, begin, show }) {
  const { cause, others, ruledOut, unsure, errors } = diagnosis;
  const agree = cause?.checks.filter((c) => c.ok).length;
  return (
    <section className={styles.evidence} aria-labelledby="evidence">
      <div>
        <h2 id="evidence">{cause ? "How we know" : "What we checked"}</h2>
        {cause ? (
          <>
            <p>
              {agree} of {cause.checks.length} checks agree.
            </p>
            <ul>
              {cause.checks.map((check) => (
                <li key={check.text} data-ok={check.ok}>
                  <svg viewBox="0 0 24 24" role="img" aria-label={check.ok ? "Agrees" : "Doesn’t agree"}>
                    <path d={check.ok ? "M4 12.5l5.5 5.5L20 6.5" : "M5 12h14"} />
                  </svg>
                  <span>
                    {check.text}
                    {check.t !== undefined && (
                      <button onClick={() => show(check.t)} aria-label={`Show the screen at ${clock(check.t - begin)}`}>
                        {clock(check.t - begin)}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {cause.urls.length > 0 && (
              <>
                <h3>Where to look</h3>
                {cause.urls.map((url) => (
                  <code key={url} className={styles.address}>
                    {plain(url, 300)}
                  </code>
                ))}
              </>
            )}
          </>
        ) : (
          <p>None of the five causes that we can recognise fits these notes, so we won’t guess.</p>
        )}
        {others.length > 0 && (
          <>
            <h3>This may also have played a part</h3>
            <ul className={styles.plainList}>
              {others.map(({ id, because, fix }) => (
                <li key={id}>
                  {because[0].toUpperCase() + because.slice(1)}. {fix}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div>
        {ruledOut.length > 0 && (
          <>
            <h3>What it wasn’t</h3>
            <ul className={styles.plainList}>
              {ruledOut.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </>
        )}
        {unsure.length > 0 && (
          <>
            <h3>What these notes can’t tell</h3>
            <ul className={styles.plainList}>
              {unsure.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </>
        )}
        {errors.length > 0 && (
          <>
            <h3>{errors.length === 1 ? "The error code, explained" : "The error codes, explained"}</h3>
            <ul className={styles.plainList}>
              {errors.map(({ code, name, means }) => (
                <li key={name}>
                  <b>{code}</b> ({name}): {means}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
