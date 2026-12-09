// Where an aligner lost its place in a recording: an entry that runs on with
// none of its ayah's words in it. An aligner that can't follow a stretch, such
// as Khalid Al-Jalil going back from An-Naml 93 to 64 and reciting on to 93
// again, can stretch one entry over all of it, and every check of the starts
// passes, because the starts it lacks simply aren't there. Its own word
// timings give it away: they find the ayah's words at its two ends, and none
// between. See docs/catalog.md.
import type { AyahTiming } from "./mp3quran.ts";

/** Where words were heard: `[start, end]` in milliseconds. */
export type Words = [start: number, end: number][];

/** The longest stretch of an entry that holds none of these words. */
export function wordless([, start, end]: AyahTiming, words: Words): number {
  let reached = start;
  let longest = 0;
  for (const [from, to] of words.filter(([from, to]) => to > start && from < end).sort((a, b) => a[0] - b[0])) {
    longest = Math.max(longest, from - reached);
    reached = Math.max(reached, to);
  }
  return Math.max(longest, end - reached);
}

/**
 * How long an entry may hold none of its ayah's words. On 9 December 2026,
 * over the 116,107 entries 15 s or longer of the 49 reciters then listed,
 * mp3quran's word timings leave such a stretch under 6.6 s at the 99th
 * percentile and 11.4 s at the 99.9th, and 41.2 s at most, in a long ayah of
 * Husary's mujawwad (then Kalbani's 35.2 s and Budair's 32.1 s). Where v4 lost
 * its place, Al-Jalil's An-Naml 64 holds none for 104.7 s and Ibrahim
 * Al-Dosari's Ibrahim 22 for 124.3 s.
 */
export const LOST_MS = 60_000;

/** The entries in which the aligner lost its place, with how long each holds none of its words; `words` are those
 *  heard in each entry, null where the aligner times none, as mp3quran's basmala. */
export function lostPlaces(entries: AyahTiming[], words: (Words | null)[]): { entry: AyahTiming; wordless: number }[] {
  return entries.flatMap((entry, i) => {
    const heard = words[i];
    const longest = heard ? wordless(entry, heard) : 0;
    return longest > LOST_MS ? [{ entry, wordless: longest }] : [];
  });
}
