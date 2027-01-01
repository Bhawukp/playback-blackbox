"use client";

import { useRef, useState } from "react";
import styles from "./home.module.css";

const TOP = `import { createBlackbox } from "playback-blackbox";`;
const BOX = `const box = createBlackbox({
  server: "https://your-server.workers.dev",
  key: "YOUR_PUBLIC_KEY",
});`;
const PLAYERS = {
  "Shaka Player": `// Your code, unchanged
import shaka from "shaka-player";
const player = new shaka.Player();
await player.attach(video);

// Add this, before player.load()
${TOP}

${BOX}
box.attach(player);`,
  "hls.js": `// Your code, unchanged
import Hls from "hls.js";
const hls = new Hls();
hls.attachMedia(video);

// Add this, before hls.loadSource()
${TOP}

${BOX}
box.attach(hls);`,
  "<video>": `// Your code, unchanged
const video = document.querySelector("video");

// Add this
${TOP}

${BOX}
box.attach(video);`,
  React: `import { useEffect, useRef } from "react";
${TOP}

${BOX}

export function Player({ src }) {
  const video = useRef(null);

  useEffect(() => box.attach(video.current), []);

  return (
    <>
      <video ref={video} src={src} controls />
      <button onClick={() => box.report()}>Report a problem</button>
    </>
  );
}`,
};
const NAMES = Object.keys(PLAYERS);

export function Code({ children }) {
  const [status, setStatus] = useState("Copy");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setStatus("Copied");
    } catch {
      setStatus("Not allowed");
    }
    setTimeout(() => setStatus("Copy"), 1800);
  };
  return (
    <div className={styles.code}>
      <pre tabIndex={0}>{children}</pre>
      <button onClick={copy} aria-live="polite">
        {status}
      </button>
    </div>
  );
}

export default function Install() {
  const [name, choose] = useState(NAMES[0]);
  const tabs = useRef(null);
  const move = (event) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    const next = (NAMES.indexOf(name) + by + NAMES.length) % NAMES.length;
    choose(NAMES[next]);
    tabs.current.children[next].focus();
  };
  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Your player" ref={tabs} onKeyDown={move}>
        {NAMES.map((n) => (
          <button key={n} role="tab" aria-selected={n === name} aria-controls="code" tabIndex={n === name ? 0 : -1} onClick={() => choose(n)}>
            {n}
          </button>
        ))}
      </div>
      <div id="code" role="tabpanel" aria-label={`Code for ${name}`}>
        <Code>{PLAYERS[name]}</Code>
      </div>
    </>
  );
}
