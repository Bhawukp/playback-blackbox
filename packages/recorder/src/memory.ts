/* The five-minute memory, like a dashcam: new notes push out the oldest ones. */

export interface Note {
  /** Milliseconds since the recording started. */
  t: number;
  /** The kind of note. */
  k: string;
  [field: string]: unknown;
}

export interface Line {
  t: number;
  k: string;
  text: string;
}

export const KEEP_MS = 5 * 60_000;
export const KEEP_BYTES = 2_000_000;
const KEEP_ERRORS = 20;

export class Memory {
  private lines: Line[] = [];
  private bytes = 0;
  /** Errors that are too old to keep, but too important to lose. */
  private errors: Line[] = [];
  /** What the player was doing when the oldest note we still have was written. */
  private before: Record<string, unknown> = {};
  private keepMs: number;
  private keepBytes: number;

  constructor(keepMs = KEEP_MS, keepBytes = KEEP_BYTES) {
    this.keepMs = keepMs;
    this.keepBytes = keepBytes;
  }

  add(note: Note): Line {
    const line = { t: note.t, k: note.k, text: JSON.stringify(note) };
    this.lines.push(line);
    this.bytes += line.text.length;
    this.trim();
    return line;
  }

  /** Puts back notes from before a page reload. */
  restore(old: Line[]): void {
    this.lines = [...old, ...this.lines];
    for (const line of old) this.bytes += line.text.length;
    this.trim();
  }

  private trim(): void {
    const last = this.lines[this.lines.length - 1];
    if (!last) return;
    let drop = 0;
    for (const line of this.lines) {
      if (line === last || (line.t >= last.t - this.keepMs && this.bytes <= this.keepBytes)) break;
      drop++;
      this.bytes -= line.text.length;
      this.forget(line);
    }
    if (drop) this.lines.splice(0, drop);
  }

  private forget(line: Line): void {
    if (line.k === "error") {
      this.errors.push(line);
      if (this.errors.length > KEEP_ERRORS) this.errors.shift();
    } else if (line.k === "state") {
      this.before.s = JSON.parse(line.text).s;
    } else if (line.k === "abr") {
      const { res, br } = JSON.parse(line.text);
      Object.assign(this.before, { res, br });
    }
  }

  /** Every note we still have, oldest first. */
  read(): string[] {
    const first = this.lines[0];
    const start = first && Object.keys(this.before).length ? [JSON.stringify(Object.assign({ t: first.t, k: "start" }, this.before))] : [];
    return [...this.errors.map((e) => e.text), ...start, ...this.lines.map((l) => l.text)];
  }
}
