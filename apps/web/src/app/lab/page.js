import Header from "../site/Header";
import Zoo from "../zoo/Zoo";
import styles from "../zoo/zoo.module.css";

export const metadata = {
  title: "Test your own server | Playback Black Box",
  description: "Break a video on purpose, and send the report to your own Black Box server.",
  robots: { index: false },
};

/* The Bug Zoo, connected to a real server. For people who run this website themselves. */
export default function LabPage() {
  const server = process.env.NEXT_PUBLIC_BLACKBOX_SERVER;
  return (
    <>
      <Header />
      <main className={styles.page}>
        <h1>Test your own server</h1>
        <p className={styles.lede}>
          {server
            ? "The Bug Zoo, but reports go to the server in this website’s settings. After you report, your inbox opens."
            : "No server is connected yet, so reports stay in this browser. The guide in apps/server explains how to connect yours."}
        </p>
        <Zoo server={server} serverKey={process.env.NEXT_PUBLIC_BLACKBOX_KEY} />
      </main>
    </>
  );
}
