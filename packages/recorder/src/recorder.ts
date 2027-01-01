/* What an adapter can write down. An adapter translates one kind of player into these calls. */

export type State = "loading" | "playing" | "paused" | "buffering" | "ended" | "error";

export interface Recorder {
  note(kind: string, data?: Record<string, unknown>): void;
  /** Written only when it changes. */
  state(state: State): void;
  /** Called every half second. Skipped when a paused player hasn't changed. */
  sample(data: Record<string, unknown>): void;
  /** The player can't continue. In automatic mode, this saves a report. */
  fatal(): void;
  /** Wraps a listener, so that a mistake of ours can never reach the player. */
  safe<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void;
}

export interface Adapter {
  name: string;
  version?: string;
  /** Called every half second. */
  tick(): void;
  detach(): void;
}

export const round = (n: number) => Math.round(n * 100) / 100;

const LONG_WAIT_MS = 2000;

/** Notes a piece that is still arriving during a freeze, every two seconds. A viewer may report before the slow one is complete. */
export function noteWaiting(rec: Recorder, piece: { noted?: number }, type: string, url: string, since: number): void {
  const now = performance.now();
  if (now - since < LONG_WAIT_MS || now - (piece.noted ?? 0) < LONG_WAIT_MS) return;
  piece.noted = now;
  rec.note("waiting", { type, url, ms: Math.round(now - since) });
}

/** The same numbers for every player, so that a failure reads the same. They are Shaka's. */
export const TIMED_OUT = 1003;
