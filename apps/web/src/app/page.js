import Image from "next/image";
import Link from "next/link";
import { VERSION } from "playback-blackbox";
import still from "./still.jpg";
import styles from "./page.module.css";

const REPO = "https://github.com/Bhawukp/playback-blackbox";

/* The site shell. The 3D story and the live demo replace this page in Phase 5. */
export default function Home() {
  return (
    <main className={styles.page}>
      <Image className={styles.picture} src={still} alt="" preload sizes="100vw" />
      <div className={styles.words}>
        <p className={styles.name}>Playback Black Box</p>
        <h1>Find out why the video froze</h1>
        <p className={styles.lede}>
          A flight recorder for your video player. When a viewer has a problem, it shows you what went wrong and how to fix
          it.
        </p>
        <div className={styles.buttons}>
          <Link className={styles.button} href="/r#example">
            See an example report
          </Link>
          <a className={styles.second} href={REPO}>
            Follow progress on GitHub
          </a>
        </div>
        <p className={styles.status}>
          Being built in the open. The npm package isn’t released yet (version {VERSION}).
        </p>
      </div>
    </main>
  );
}
