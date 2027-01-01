import Link from "next/link";
import { REPO } from "./Header";
import styles from "./site.module.css";

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div>
        <p className={styles.big}>Stop guessing why it froze</p>
        <nav aria-label="More">
          <Link href="/#demo">Break a video</Link>
          <Link href="/zoo">Bug Zoo</Link>
          <Link href="/docs">Docs</Link>
          <Link href="/r">Open a report</Link>
          <Link href="/inbox">Inbox</Link>
          <a href={REPO}>GitHub</a>
        </nav>
        <p className={styles.fine}>
          Open source, MIT licence. Film: “Spring” by <a href="https://studio.blender.org/films/spring/">Blender Foundation</a>,{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, cropped and shortened.
        </p>
      </div>
    </footer>
  );
}
