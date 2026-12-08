import { homedir } from "node:os";
import { join } from "node:path";

/** Downloads, API answers and reports: large, and never committed. */
export const CACHE = join(homedir(), ".cache", "bisawt");
export const AUDIO = join(CACHE, "audio");
export const REPORTS = join(CACHE, "reports");

/** A reciter's pause check in a line, written by the build and shown in the survey's shortlist. */
export const pauseCheckFile = (id: string) => join(REPORTS, `${id}.pause-check.txt`);

export const REPO = join(import.meta.dirname, "..", "..");
