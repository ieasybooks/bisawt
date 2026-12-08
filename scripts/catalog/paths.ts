import { homedir } from "node:os";
import { join } from "node:path";

/** Downloads, API answers and reports: large, and never committed. */
export const CACHE = join(homedir(), ".cache", "bisawt");
export const REPORTS = join(CACHE, "reports");

export const surahNumber = (surah: number) => String(surah).padStart(3, "0");

/** Where an mp3quran recording's file for a surah is downloaded to and measured from. Kept
 *  by the recording, so a reciter moved to another one in catalog/reciters.json gets its files. */
export const audioFile = (read: number, surah: number) => join(CACHE, "audio", String(read), `${surahNumber(surah)}.mp3`);

/** A reciter's pause check on a recording in a line, written by the build and shown in the survey's shortlist. */
export const pauseCheckFile = (id: string, read: number) => join(REPORTS, `${id}.${read}.pause-check.txt`);

export const REPO = join(import.meta.dirname, "..", "..");
