"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createBlackbox } from "playback-blackbox";
import { DEMO_SERVER, nextReport, setFault, startNetwork } from "./network";

const START = { status: "idle", fault: null, frozen: false, saved: 0 };
const STILL_MS = 1500; // no new picture for this long is a freeze

/**
 * Plays a real film in a real player, breaks it, and reports it with our own package, used the way a customer would.
 * status: idle, loading, playing, blocked (the browser wants a click first) or failed.
 */
export function useBench({ server = DEMO_SERVER, key = "demo" } = {}) {
  const video = useRef(null);
  const box = useRef(null);
  const [run, setRun] = useState({ count: 0, exhibit: null });
  const [state, setState] = useState(START);
  const change = useCallback((part) => setState((was) => (Object.entries(part).every(([k, v]) => was[k] === v) ? was : { ...was, ...part })), []);

  const breakIt = useCallback(
    async (fault) => {
      await setFault(fault);
      change({ fault });
    },
    [change],
  );

  useEffect(() => {
    if (!run.exhibit) return;
    const { film, fault, first } = run.exhibit;
    const element = video.current;
    let current;
    let detach;
    let cancelled = false;
    let last = -1;
    let moved = performance.now();
    let waiting = true; // the player is still trying to start, so a still picture isn't a freeze yet

    const watch = setInterval(() => {
      const { currentTime, buffered } = element;
      if (currentTime !== last || waiting) moved = performance.now();
      last = currentTime;
      let saved = 0;
      for (let i = 0; i < buffered.length; i++) if (buffered.start(i) <= currentTime + 0.1) saved = Math.max(saved, buffered.end(i) - currentTime);
      setState((was) => {
        const frozen = was.fault !== null && !element.ended && performance.now() - moved > STILL_MS;
        const rounded = Math.round(saved * 10) / 10;
        return was.frozen === frozen && was.saved === rounded ? was : { ...was, frozen, saved: rounded };
      });
    }, 200);

    (async () => {
      await startNetwork();
      await setFault(first ? fault : null);
      const started = await film(element);
      if (cancelled) return started.stop();
      current = started;
      // These two lines are all that a customer adds.
      box.current = createBlackbox({ server, key });
      detach = box.current.attach(started.player);
      if (first) change({ fault });
      await started.play();
      waiting = false;
      if (cancelled) return;
      await element.play().then(
        () => change({ status: "playing" }),
        () => change({ status: "blocked" }),
      );
    })().catch((error) => {
      waiting = false;
      if (cancelled || first) return; // this one is meant to fail
      console.warn(error);
      change({ status: "failed" });
    });

    return () => {
      cancelled = true;
      clearInterval(watch);
      detach?.();
      current?.stop();
      if (navigator.serviceWorker?.controller) setFault(null);
    };
  }, [run, server, key, change]);

  /** Starts a film from the beginning, in good health unless the exhibit says otherwise. */
  const start = useCallback((exhibit) => {
    setState({ ...START, status: "loading" });
    setRun(({ count }) => ({ count: count + 1, exhibit }));
  }, []);

  const play = useCallback(() => video.current.play().then(() => change({ status: "playing" })), [change]);

  /** Reports the problem. With the pretend server, it also gives the address where the report can be read. */
  const report = useCallback(async () => {
    const arrives = server === DEMO_SERVER ? nextReport() : null;
    await box.current.report({ note: "It froze" });
    return arrives;
  }, [server]);

  return { ...state, video, count: run.count, exhibit: run.exhibit, start, play, breakIt, report };
}
