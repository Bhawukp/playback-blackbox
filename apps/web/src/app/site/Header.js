import Link from "next/link";
import styles from "./site.module.css";

export const REPO = "https://github.com/Bhawukp/playback-blackbox";

export default function Header() {
  return (
    <header className={styles.header}>
      <div>
        <Link className={styles.logo} href="/">
          <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true">
            <path fill="#ff5a1c" d="M4 0h17a4 4 0 0 1 4 4v5h1a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" />
            <path fill="#05191d" d="M9 5l8 5-8 5z" />
          </svg>
          Playback Black Box
        </Link>
        <nav aria-label="Main">
          <Link href="/#demo">Demo</Link>
          <Link href="/#install">Install</Link>
          <Link href="/zoo">Bug Zoo</Link>
          <Link href="/docs">Docs</Link>
        </nav>
      </div>
    </header>
  );
}
