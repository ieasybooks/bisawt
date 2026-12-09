import { homedir } from "node:os";
import { join } from "node:path";

/** Downloads, API answers and reports: large, and never committed. */
export const CACHE = join(homedir(), ".cache", "bisawt");
export const REPORTS = join(CACHE, "reports");

export const surahNumber = (surah: number) => String(surah).padStart(3, "0");

/** Where an mp3quran recitation's file for a surah is downloaded to and measured
 *  from: `audio/maher-muaiqly/r3/001.mp3`. Kept by the recitation, so a reciter
 *  moved to another one in catalog/reciters.json gets its files. */
export const audioFile = (recitation: string, surah: number) => join(CACHE, "audio", recitation, `${surahNumber(surah)}.mp3`);

/** A reciter's pause check on a recitation in a line, written by the build and shown in the survey's shortlist. */
export const pauseCheckFile = (id: string, recitation: string) => join(REPORTS, `${id}.${recitation.replaceAll("/", "-")}.pause-check.txt`);

export const REPO = join(import.meta.dirname, "..", "..");
