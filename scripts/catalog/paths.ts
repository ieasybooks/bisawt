import { homedir } from "node:os";
import { join } from "node:path";

/** Downloads, API answers and reports: large, and never committed. */
export const CACHE = join(homedir(), ".cache", "bisawt");
export const REPORTS = join(CACHE, "reports");

export const surahNumber = (surah: number) => String(surah).padStart(3, "0");

/** Where a reciter's file for a surah is downloaded to and measured from. */
export const audioFile = (id: string, surah: number) => join(CACHE, "audio", id, `${surahNumber(surah)}.mp3`);

/** A reciter's pause check in a line, written by the build and shown in the survey's shortlist. */
export const pauseCheckFile = (id: string) => join(REPORTS, `${id}.pause-check.txt`);

export const REPO = join(import.meta.dirname, "..", "..");
