import Link from "next/link";
import { VERSION } from "playback-blackbox";
import Demo from "./home/Demo";
import Install, { Code } from "./home/Install";
import styles from "./home/home.module.css";
import Footer from "./site/Footer";
import Header, { REPO } from "./site/Header";
import Story from "./story/Story";

const GUIDE = `${REPO}/tree/main/apps/server`;

const QUESTIONS = [
  ["Does the viewer have to make the problem happen again?", "No. The last five minutes are already on their device, so they can report it right after it happens, even after reloading the page."],
  ["Will it slow down my video?", "The package is under 7 KB. Twice a second it reads a few numbers from the player, which takes about 0.2 milliseconds on a laptop, and under 1 millisecond on one that we slowed down four times."],
  ["Do I need my own server?", "Yes, a small one on a free Cloudflare account. The code and the guide are included. Your reports go to your database, and we never see them. Without a server, a report is saved as a file."],
  ["Do you store my videos?", "No. Videos are never copied or uploaded. A report is a small text file about what the player did."],
  ["How does it find the cause?", "With fixed rules, not guesswork and not AI. Every answer lists the checks behind it and what it ruled out. When nothing fits, it says that it doesn’t know."],
];

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <div className={styles.story}>
          <Story>
            <section id="top" data-stop>
              <div>
                <h1>Find out why the video froze</h1>
                <p>
                  Playback Black Box is a flight recorder for your video player. When a viewer has a problem, it shows you what went wrong and
                  how to fix it.
                </p>
                <div className={styles.buttons}>
                  <a className={styles.button} href="#demo">
                    Break a real video
                  </a>
                  <a className={styles.second} href="#install">
                    See how to install it
                  </a>
                </div>
              </div>
            </section>
            <section id="pieces" data-stop>
              <div>
                <h2>A video arrives in pieces</h2>
                <p>
                  Your player downloads small pieces of film, a few seconds before they’re needed. While they keep coming, everything looks
                  fine.
                </p>
              </div>
            </section>
            <section id="missing" data-stop>
              <div>
                <h2>One piece never comes</h2>
                <p>
                  Piece 10 isn’t on the server. The player keeps asking for it. The picture still moves, because a few seconds were saved
                  ahead.
                </p>
              </div>
            </section>
            <section id="frozen" data-stop>
              <div>
                <h2>Then the picture freezes</h2>
                <p>All you hear is “it froze”. When you check, it works for you, and the evidence is gone.</p>
                <ul className={styles.ask}>
                  <li>Was it their internet, or our server?</li>
                  <li>Which part of the video failed?</li>
                  <li>What happened just before?</li>
                </ul>
              </div>
            </section>
            <section id="notes" data-stop>
              <div>
                <h2>Black Box was taking notes</h2>
                <p>
                  Like the recorder on a plane, it sits beside your player and writes down what happens. The last five minutes stay on the
                  viewer’s device until they tap “Report a problem”.
                </p>
              </div>
            </section>
            <section id="cause" data-stop>
              <div>
                <h2>Go back and see the cause</h2>
                <div className={styles.found}>
                  <h3>A piece of the video was missing</h3>
                  <p>The server didn’t have piece 10. The viewer’s internet was fine.</p>
                  <p>
                    <b>Fix:</b> upload each piece before the playlist lists it.
                  </p>
                </div>
                <div className={styles.buttons}>
                  <a className={styles.second} href="#demo">
                    Now try it on a real player
                  </a>
                </div>
              </div>
            </section>
          </Story>
        </div>

        <section id="demo" className={styles.band} data-tone="raised">
          <div>
            <h2>Try it: break this video</h2>
            <p className={styles.lede}>
              First you’re the viewer. Then you’re the developer who reads the report. The film, the player and the notes are real, and
              everything stays in your browser.
            </p>
            <Demo />
            <p className={styles.note}>
              Want more? <Link href="/zoo">The Bug Zoo</Link> also has a stuck live channel and refused copy protection.
            </p>
          </div>
        </section>

        <section id="product" className={styles.band}>
          <div>
            <h2>You decide when notes are sent</h2>
            <p className={styles.lede}>With 100 viewers or 100,000, you only receive the reports you asked for.</p>
            <ul className={styles.modes}>
              <li>
                <h3>When they report it</h3>
                <p>Notes stay on the device until the viewer taps “Report a problem”.</p>
                <b>The default. Good for most apps.</b>
              </li>
              <li>
                <h3>For one viewer</h3>
                <p>Somebody keeps having trouble? Send them a link. It turns itself off after 48 hours.</p>
                <b>Good for TVs and rare bugs.</b>
              </li>
              <li>
                <h3>Every serious failure</h3>
                <p>Errors and long freezes are sent by themselves, five a day for each device.</p>
                <b>Good for test teams.</b>
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.band} data-tone="raised">
          <div className={styles.halves}>
            <div>
              <h2>Private by design</h2>
              <div className={styles.lists}>
                <div>
                  <h3>Written down</h3>
                  <ul>
                    <li>Loaded and failed pieces</li>
                    <li>Video quality</li>
                    <li>Freezes and errors</li>
                    <li>Device and browser</li>
                  </ul>
                </div>
                <div>
                  <h3>Never recorded</h3>
                  <ul>
                    <li>The video or its sound</li>
                    <li>The viewer’s screen</li>
                    <li>Cookies or passwords</li>
                    <li>Secret parts of web addresses</li>
                  </ul>
                </div>
              </div>
            </div>
            <div>
              <h2>Works with your player</h2>
              <ul className={styles.players}>
                <li>
                  <b>Shaka Player</b>
                  <span>Full detail, used in the demo</span>
                </li>
                <li>
                  <b>hls.js</b>
                  <span>Basics now, full detail planned</span>
                </li>
                <li>
                  <b>Plain &lt;video&gt;</b>
                  <span>Basics</span>
                </li>
                <li>
                  <b>Other web players</b>
                  <span>Basics, through their &lt;video&gt;</span>
                </li>
                <li>
                  <b>YouTube or Vimeo embeds</b>
                  <span>Not possible</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section id="install" className={styles.band}>
          <div>
            <h2>Add it to your code</h2>
            <p className={styles.lede}>You keep your own player and your own videos.</p>
            <p className={styles.note}>
              <b>Not on npm yet.</b> This is version {VERSION}, and the code below already works from{" "}
              <a href={REPO}>the repository on GitHub</a>.
            </p>
            <ol className={styles.install}>
              <li>
                <div>
                  <h3>1. Install the package</h3>
                  <p>It doesn’t include or replace a player.</p>
                </div>
                <Code>npm install playback-blackbox</Code>
              </li>
              <li>
                <div>
                  <h3>2. Connect it to your player</h3>
                  <p>Pass in the player you already have. Black Box finds out which one it is.</p>
                </div>
                <div>
                  <Install />
                </div>
              </li>
              <li>
                <div>
                  <h3>3. Add a report button</h3>
                  <p>Put it near your video or in your help menu.</p>
                </div>
                <Code>{`reportButton.onclick = async () => {
  await box.report();
  reportButton.textContent = "Thank you";
};`}</Code>
              </li>
              <li>
                <div>
                  <h3>4. Read the reports</h3>
                  <p>
                    <a href={GUIDE}>Set up your free server</a> in about ten minutes. Then your reports are in <Link href="/inbox">the inbox</Link>
                    , with the same problems grouped together.
                  </p>
                </div>
                <div>
                  <Link className={styles.second} href="/r#example">
                    See an example report
                  </Link>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className={styles.band} data-tone="raised">
          <div>
            <h2>Common questions</h2>
            <div className={styles.questions}>
              {QUESTIONS.map(([question, answer]) => (
                <details key={question}>
                  <summary>{question}</summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
