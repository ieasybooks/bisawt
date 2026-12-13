import { homedir } from "node:os";
import { join } from "node:path";

/** Downloads, API answers and reports: large, and never committed. */
export const CACHE = join(homedir(), ".cache", "bisawt");
export const REPORTS = join(CACHE, "reports");

export const surahNumber = (surah: number) => String(surah).padStart(3, "0");

/** A reciter's pause check on a recitation in a line, written by the build and shown in the survey's shortlist. */
export const pauseCheckFile = (id: string, recitation: string) => join(REPORTS, `${id}.${recitation.replaceAll("/", "-")}.pause-check.txt`);

export const REPO = join(import.meta.dirname, "..", "..");

/** The catalog the build writes, the apps bundle and the uploader sends to the bucket. */
export const CATALOG_FILE = join(REPO, "packages", "catalog", "catalog.json");
