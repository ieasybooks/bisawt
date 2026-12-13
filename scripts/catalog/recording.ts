// Where a reciter's audio and timings come from: an mp3quran recording (mp3quranSource.ts) or a QUA one
// (quaSource.ts). Each gives every surah's audio as its aligner timed it, and what the catalog serves in its place,
// if anything (serve.ts).
import type { Encoding } from "./reencode.ts";
import type { Timeline } from "./timings.ts";

/** A surah's audio as its aligner timed it, and the aligner's timeline of it, in ms from the start of that audio. */
export type Timed = Timeline & { file: string; data: Buffer; sha256: string };

/** What the catalog serves in place of a timed file: a better copy of the same recording (replace.ts), or our
 *  re-encode of it (reencode.ts). */
export type InPlace = { copy: string } | { reencode: Encoding };

export type Recording = {
  /** For the report: the recording, where its audio is, and whose timings. */
  about: string;
  /** Whose alignment the timings are. */
  aligner: "mp3quran" | "QUA";
  timed: (surah: number) => Promise<Timed>;
  inPlace: (surah: number, timed: Timed) => Promise<InPlace | null>;
};
