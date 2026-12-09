import { hasBasmala, SURAHS } from "@bisawt/catalog";
import type { AyahTiming } from "./mp3quran.ts";

/** How far ahead of its voice an ayah starts. mp3quran's starts sit at the
 *  voice, so a tap there could clip the first consonant; this puts the start
 *  inside the pause before it. */
export const LEAD_MS = 200;

/** One surah's timings in the catalog's shape, from mp3quran's (mp3quran.ts):
 *  when the basmala and each ayah start, ayah 1 first.
 *
 *  - Each start is LEAD_MS ahead of its voice, or halfway back to the voice
 *    before it where the pause is shorter, so it never takes the end of the
 *    ayah before.
 *  - Ayah 0 is the basmala. Al-Fatihah's basmala is its ayah 1, and At-Tawbah
 *    has none; elsewhere the basmala is null where the reciter doesn't say it.
 *    Whatever comes before, such as the isti'adha, isn't timed.
 *  - An ayah recited again keeps its first time.
 *
 *  Anything else is a problem: a missing or unknown ayah, an ayah that starts
 *  no later than the one before it, or timings that end more than a second
 *  after the file does (`fileMs`, its playing time). */
export function surahTimings(
  entries: AyahTiming[],
  surah: number,
  fileMs: number,
): { basmala: number | null; ayat: number[] } | { problems: string[] } {
  const ayat = SURAHS[surah - 1]!.ayat;
  const starts = new Map<number, number>();
  // Where the voice before stops: the furthest end so far, as a repeat can be timed inside the ayah it follows.
  let heard = 0;
  for (const [ayah, start, end] of entries) {
    const gap = Math.max(0, start - heard);
    if (!starts.has(ayah)) starts.set(ayah, start - Math.min(LEAD_MS, Math.floor(gap / 2)));
    heard = Math.max(heard, end);
  }
  const first = hasBasmala(surah) ? 0 : 1;
  const problems: string[] = [];
  const missing = Array.from({ length: ayat }, (_, i) => i + 1).filter((n) => !starts.has(n));
  const extra = [...starts.keys()].filter((n) => !Number.isInteger(n) || n < first || n > ayat);
  // Said the same way in every surah, so a survey can count them together.
  if (missing.length === 1 && missing[0] === ayat) problems.push("no timing for the last ayah");
  else if (missing.length) problems.push(`no timing for ${ayahList(missing)}`);
  if (extra.length) problems.push(`unexpected entries for ${ayahList(extra)}`);
  if (problems.length) return { problems };
  const order = [...starts].filter(([n]) => n >= first).sort(([a], [b]) => a - b);
  const back = order.find(([, at], i) => i > 0 && at <= order[i - 1]![1]);
  if (back) problems.push(`ayah ${back[0]} starts no later than the one before it`);
  if (order.some(([, at]) => !Number.isInteger(at) || at < 0)) problems.push("a start that isn't a whole number of milliseconds from 0");
  if (Math.max(...entries.map(([, , end]) => end)) > fileMs + 1000) problems.push("timings run past the end of the file");
  if (problems.length) return { problems };
  return { basmala: starts.get(0) ?? null, ayat: order.filter(([n]) => n > 0).map(([, at]) => at) };
}

/** Where the reciter goes back to an ayah before the furthest one he has
 *  reached, as an imam does in prayer. With one start per ayah, the ayat page
 *  lights the later ayah all through the repeat. */
export function returns(entries: AyahTiming[]): number[] {
  let furthest = 0;
  return entries.flatMap(([ayah]) => {
    if (ayah < furthest && ayah > 0) return [ayah];
    furthest = Math.max(furthest, ayah);
    return [];
  });
}

function ayahList(numbers: number[]): string {
  const shown = numbers.slice(0, 8).join(", ");
  return `${numbers.length === 1 ? "ayah" : "ayat"} ${shown}${numbers.length > 8 ? ` and ${numbers.length - 8} more` : ""}`;
}
