// Where a reciter's audio and timings come from: an mp3quran recording, or a QUA one (quaSource.ts).
import type { Timeline } from "./timings.ts";

/** A surah's audio as its aligner timed it, and the aligner's timeline of it, in ms from the start of that audio. */
export type Timed = Timeline & { file: string; data: Buffer; sha256: string };
