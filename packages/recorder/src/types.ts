/**
 * The public API, as locked in PLAN.md section 1.
 * Changing a name here changes the code that customers write, so it needs the owner's approval.
 */

/**
 * When notes leave the viewer's device.
 * - `on-demand` (default): only when the viewer reports a problem.
 * - `automatic`: also after an error or a long freeze.
 * - `off`: nothing is recorded.
 *
 * "One viewer" mode isn't a value here: a link or code switches a single device to `automatic` for 48 hours.
 */
export type Mode = "on-demand" | "automatic" | "off";

export interface BlackboxOptions {
  /**
   * Address of your own Black Box server. There is no default address. Without it, `report()` saves a file, and
   * automatic reports stay on the device.
   */
  server?: string;
  /** Your project's public key. It can only add reports, so it is safe in client code. */
  key?: string;
  mode?: Mode;
}

export interface ReportOptions {
  /** What the viewer typed, if you asked them. */
  note?: string;
}

export interface Blackbox {
  /** Pass the player you already have: a Shaka player, an Hls object or a `<video>`. Returns a detach function. */
  attach(player: object): () => void;
  /** Call this from your "Report a problem" button. Resolves when the report is safe on the device. Sending goes on behind the scenes. */
  report(options?: ReportOptions): Promise<void>;
}
