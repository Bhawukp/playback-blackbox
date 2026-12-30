declare const __VERSION__: string;

/** Version of this package. Written into every report. */
export const VERSION: string = __VERSION__;

/** Version of the report file format. Changes only when old report pages could no longer read new files. */
export const FORMAT_VERSION = 1;

export type { Blackbox, BlackboxOptions, Mode, ReportOptions } from "./types.js";
