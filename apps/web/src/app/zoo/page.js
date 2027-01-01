import Footer from "../site/Footer";
import Header from "../site/Header";
import Zoo from "./Zoo";
import styles from "./zoo.module.css";

export const metadata = {
  title: "The Bug Zoo | Playback Black Box",
  description: "Watch real video failures happen: missing pieces, slow internet, a stuck live channel, refused copy protection. Then read the report.",
};

export default function ZooPage() {
  return (
    <>
      <Header />
      <main className={styles.page}>
        <h1>The Bug Zoo</h1>
        <p className={styles.lede}>
          Seven films, six of them with a real problem. Pick one, watch it break, and see what a report would tell you. Everything stays in
          this browser.
        </p>
        <Zoo />
      </main>
      <Footer />
    </>
  );
}
