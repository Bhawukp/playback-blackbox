/* Sends reports to the customer's own server. A report is first kept on the device, so that closing the page,
   losing the internet or a busy server doesn't lose it. The server recognises a report that arrives twice. */
import { pack } from "./file.ts";
import { putReport, removeReport, unsentReports, type Kept } from "./store.ts";

const FIRST_WAIT_MS = 5000;
const LONGEST_WAIT_MS = 300_000;
const MOST_TRIES = 12; // then we wait for the next visit
const TIMEOUT_MS = 30_000;
/** The browser finishes small requests even when the page closes. The limit is 64 KB for all of them together. */
const SMALL = 60_000;

export class Sender {
  /** For browsers that don't let us store anything. */
  private memory = new Map<string, Kept>();
  private busy = false;
  private again = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private server: string;
  private key: string;

  constructor(server: string, key = "") {
    this.server = server.replace(/\/+$/, "");
    this.key = key;
  }

  /** Resolves when the report is safe on the device. Reports that aren't finished are sent only if the page dies. */
  async keep(id: string, text: string, auto: boolean, finished = true): Promise<void> {
    const report: Kept = { at: Date.now(), text, auto, to: this.server, after: finished ? 0 : Date.now() + 15_000 };
    await putReport(id, report).catch(() => this.memory.set(id, report));
    if (finished) this.retry();
  }

  /** The page is closing. There is no time left to compress anything, so only a small report makes it. The rest goes next time. */
  lastChance(id: string, text: string): void {
    const body = new Blob([text]);
    if (body.size < SMALL) this.post(id, body).catch(() => {});
  }

  /** Something changed, such as a new report or the internet coming back. Try now. */
  retry(): void {
    this.tries = 0;
    void this.flush();
  }

  async flush(): Promise<void> {
    this.again = true;
    if (this.busy) return;
    this.busy = true;
    clearTimeout(this.timer);
    let failed = false;
    let next = Infinity; // when an unfinished report may go
    while (this.again) {
      this.again = failed = false;
      next = Infinity;
      const stored = await unsentReports(this.server).catch((): [string, Kept][] => []);
      for (const [id, report] of [...stored, ...this.memory]) {
        if ((report.after ?? 0) > Date.now()) next = Math.min(next, report.after! - Date.now());
        else if (await this.send(id, report)) await this.settle(id, report);
        else {
          failed = true;
          break; // the others would fail too
        }
      }
    }
    this.busy = false;
    if (failed && this.tries++ < MOST_TRIES) {
      // A little chance, so that thousands of viewers don't all come back in the same second.
      next = Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (this.tries - 1)) * (0.75 + Math.random() / 2);
    }
    if (next < Infinity) this.timer = setTimeout(() => void this.flush(), next + 50);
  }

  /** Asks whether a one-viewer code is still good. Answers with the milliseconds that are left, or 0. */
  async check(code: string): Promise<number> {
    const answer = await this.fetch(`/v1/codes/${encodeURIComponent(code)}`, {});
    if (!answer.ok) return 0;
    const { left } = await answer.json();
    return Number(left) || 0;
  }

  /** True when we are finished with this report: it arrived, or the server will never want it. */
  private async send(id: string, report: Kept): Promise<boolean> {
    try {
      const { ok, status } = await this.post(id, await pack(report.text));
      if (ok) return true;
      if (status >= 500 || status === 408 || status === 429) return false;
      console.warn(`[Black Box] Your server refused a report (${status}). ${status === 401 ? "Check the public key." : "It was dropped."}`);
      return true;
    } catch {
      return false; // no internet, or no answer
    }
  }

  private async settle(id: string, report: Kept): Promise<void> {
    this.memory.delete(id);
    // An automatic report leaves an empty shell behind, which counts towards today's five.
    await (report.auto ? putReport(id, { at: report.at, text: "", auto: true }) : removeReport(id)).catch(() => {});
  }

  private post(id: string, body: Blob): Promise<Response> {
    return this.fetch("/v1/reports", { method: "POST", body, keepalive: body.size < SMALL }, { "X-Blackbox-Id": id });
  }

  private async fetch(path: string, options: RequestInit, headers: Record<string, string> = {}): Promise<Response> {
    const stop = typeof AbortController === "function" ? new AbortController() : undefined;
    const timer = setTimeout(() => stop?.abort(), TIMEOUT_MS);
    try {
      // No "..." for objects anywhere in this package: in the build for old TVs, it costs a quarter of a kilobyte.
      return await fetch(
        this.server + path,
        Object.assign({}, options, {
          headers: Object.assign({ "X-Blackbox-Key": this.key }, headers),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: stop?.signal,
        }),
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
