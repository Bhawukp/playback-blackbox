declare const __VERSION__: string;

/** Version of this package. Written into every report. */
export const VERSION: string = __VERSION__;

export { createBlackbox } from "./box.ts";
export { FORMAT_VERSION } from "./version.ts";
export type { Blackbox, BlackboxOptions, Mode, ReportOptions } from "./types.ts";
