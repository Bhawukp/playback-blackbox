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
