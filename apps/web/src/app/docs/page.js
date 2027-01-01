import Link from "next/link";
import { Code } from "../home/Install";
import Footer from "../site/Footer";
import Header, { REPO } from "../site/Header";
import styles from "./docs.module.css";

export const metadata = {
  title: "Docs | Playback Black Box",
  description: "Install the recorder, choose when reports are sent, see what is written down, and run your own free server.",
};

const SECTIONS = [
  ["install", "Install"],
  ["react", "React and Next.js"],
  ["modes", "When reports are sent"],
  ["one-viewer", "One viewer"],
  ["privacy", "Privacy"],
  ["server", "Your own server"],
  ["reading", "Reading a report"],
  ["tv", "TVs and old browsers"],
  ["trouble", "If something doesn’t work"],
];

export default function DocsPage() {
  return (
    <>
      <Header />
      <main className={styles.page}>
        <nav aria-label="On this page">
          {SECTIONS.map(([id, name]) => (
            <a key={id} href={`#${id}`}>
              {name}
            </a>
          ))}
        </nav>
        <article>
          <h1>Docs</h1>
          <p className={styles.lede}>Everything you need to add Black Box to a site that plays video.</p>

          <section id="install">
            <h2>Install</h2>
            <p>
              The package isn’t on npm yet. Until then, use it from <a href={REPO}>the repository</a>. After the release, this is the command:
            </p>
            <Code>npm install playback-blackbox</Code>
            <p>Make one box, and give it the player you already have:</p>
            <Code>{`import { createBlackbox } from "playback-blackbox";

const box = createBlackbox({
  server: "https://your-server.workers.dev",
  key: "YOUR_PUBLIC_KEY",
});

const detach = box.attach(player);  // a Shaka player, an Hls object or a <video>
box.report({ note: "It froze" });   // from your "Report a problem" button
detach();                           // when the player goes away`}</Code>
            <p>
              With Shaka Player and hls.js, attach <b>before</b> <code>player.load()</code> or <code>hls.loadSource()</code>, so that the first downloads are written down too. Without{" "}
              <code>server</code>, a report is saved as a file on the viewer’s device.
            </p>
            <p>
              <code>box.report()</code> doesn’t change your page. Show your own “Thank you” after it:
            </p>
            <Code>{`button.onclick = async () => {
  await box.report();
  button.textContent = "Thank you, we got it";
};`}</Code>
          </section>

          <section id="react">
            <h2>React and Next.js</h2>
            <p>Make the box once, outside your component. Attach it in an effect, and give back the detach function.</p>
            <Code>{`"use client";

const box = createBlackbox({ server, key });

export function Player({ src }) {
  const video = useRef(null);

  useEffect(() => box.attach(video.current), []);

  return <video ref={video} src={src} controls />;
}`}</Code>
          </section>

          <section id="modes">
            <h2>When reports are sent</h2>
            <dl>
              <dt>
                <code>mode: &quot;on-demand&quot;</code>
              </dt>
              <dd>The default. Nothing leaves the device until you call <code>box.report()</code>.</dd>
              <dt>
                <code>mode: &quot;automatic&quot;</code>
              </dt>
              <dd>Also after a serious error, or a freeze of more than eight seconds. Five a day for each device, at most.</dd>
              <dt>
                <code>mode: &quot;off&quot;</code>
              </dt>
              <dd>Nothing is recorded. Use it for viewers who haven’t agreed.</dd>
            </dl>
            <p>
              If the internet or your server fails, the report waits on the device. It’s sent later, up to a week after, and your server stores
              it only once.
            </p>
          </section>

          <section id="one-viewer">
            <h2>One viewer</h2>
            <p>
              Somebody keeps having trouble? Make a link in <Link href="/inbox">the inbox</Link> and send it to them. The device that opens it
              works as <code>automatic</code> for 48 hours. Nobody else notices anything.
            </p>
            <p>On a TV, where nobody can open a link, let the viewer type the code. Then reload your page with it:</p>
            <Code>{`location.search = "?blackbox=" + code;`}</Code>
          </section>

          <section id="privacy">
            <h2>Privacy</h2>
            <p>
              <b>Written down:</b> what the player was doing, the seconds saved ahead, the quality, each download and whether it worked, errors,
              and the type of device and browser. Only the last five minutes are kept.
            </p>
            <p>
              <b>Never written down:</b> the video, its sound, the screen, cookies, passwords and licence contents. Secret parts of web
              addresses are removed on the device, before anything is saved.
            </p>
            <p>
              Your server doesn’t store IP addresses, and deletes reports after 14 days. A viewer’s own words in <code>note</code> are kept as
              they are, so tell viewers not to write personal things there. Whether you need their consent depends on your country and your
              site.
            </p>
          </section>

          <section id="server">
            <h2>Your own server</h2>
            <p>
              Reports go to a small server on your own Cloudflare account. It’s free, needs no card and takes about ten minutes to set up.{" "}
              <a href={`${REPO}/tree/main/apps/server`}>The guide has every command</a>. You get two keys:
            </p>
            <dl>
              <dt>Public key</dt>
              <dd>For your website’s code. It can only add reports, so everybody may see it.</dd>
              <dt>Admin key</dt>
              <dd>For you. It opens the inbox. Never put it in your code.</dd>
            </dl>
            <p>
              If your site has a Content Security Policy, add your server to <code>connect-src</code>.
            </p>
          </section>

          <section id="reading">
            <h2>Reading a report</h2>
            <p>
              <Link href="/inbox">The inbox</Link> groups reports with the same cause. Each one opens with the answer: what broke, why, and how
              to fix it. Below that are the checks behind the answer, what the viewer saw, and the full notes. You can copy it all as a bug
              ticket.
            </p>
            <p>
              It knows five causes: a missing file or failing server, slow internet, a lost connection, refused copy protection, and a live
              channel that stopped. When none of them fits, it says that it doesn’t know. <Link href="/zoo">The Bug Zoo</Link> shows each of
              them for real.
            </p>
          </section>

          <section id="tv">
            <h2>TVs and old browsers</h2>
            <p>
              Without a bundler, or on an old TV, use the second file in the package. It adds one global, <code>PlaybackBlackbox</code>.
            </p>
            <Code>{`<script src="node_modules/playback-blackbox/dist/legacy.js"></script>
<script>
  const box = PlaybackBlackbox.createBlackbox();
  box.attach(document.querySelector("video"));
</script>`}</Code>
            <p>It’s built for old browsers, but it hasn’t been tested on real TVs yet.</p>
          </section>

          <section id="trouble">
            <h2>If something doesn’t work</h2>
            <dl>
              <dt>The console says “This isn’t a player we know”</dt>
              <dd>Pass the player object or the &lt;video&gt; itself, not a React ref or a wrapper around it.</dd>
              <dt>The console says “Check the public key”</dt>
              <dd>The key starts with “public_”. If you made new keys, the old one stopped working.</dd>
              <dt>A report doesn’t arrive</dt>
              <dd>
                Open your server’s address with <code>/health</code> at the end. It should say <code>&quot;ready&quot;:true</code>.
              </dd>
              <dt>YouTube and Vimeo</dt>
              <dd>Their players live in a closed frame, so Black Box can’t see them.</dd>
            </dl>
          </section>
        </article>
      </main>
      <Footer />
    </>
  );
}
