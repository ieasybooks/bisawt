import { hasBasmala, SURAHS } from "@bisawt/catalog";
import type { TimingEntry } from "./mp3quran.ts";

/** One surah's timings in the catalog's shape: when each ayah starts, ayah 1
 *  first. mp3quran's lists come in three shapes:
 *
 *  - ayat 1 to n;
 *  - ayah 0, then ayat 1 to n, where ayah 0 covers what comes before ayah 1
 *    (a basmala, an isti'adha, or silence). It is dropped: the builder finds the
 *    basmala in the recording itself.
 *  - ayat 0 to n − 1, only where a surah has no basmala before ayah 1
 *    (hasBasmala): Al-Fatihah and At-Tawbah. These lists number the
 *    first recited part 0, taking it for a basmala before ayah 1, but in
 *    Al-Fatihah the basmala is ayah 1 and At-Tawbah has none, so each number is
 *    one short. Such lists end where the recording does.
 *
 *  Anything else is a problem, and so are timings that end more than a second
 *  after the file does (`fileMs`, its playing time). */
export function normaliseTimings(
  entries: TimingEntry[],
  surah: number,
  fileMs: number,
): { starts: number[]; renumbered: boolean } | { problems: string[] } {
  const ayat = SURAHS[surah - 1]!.ayat;
  const renumbered = !hasBasmala(surah) && entries.length === ayat && entries.every((e, i) => e.ayah === i);
  const listed = renumbered ? entries.map((e) => ({ ...e, ayah: e.ayah + 1 })) : entries.filter((e) => e.ayah !== 0);
  const problems: string[] = [];
  const numbers = listed.map((e) => e.ayah);
  const missing = Array.from({ length: ayat }, (_, i) => i + 1).filter((n) => !numbers.includes(n));
  const extra = numbers.filter((n, i) => n < 1 || n > ayat || numbers.indexOf(n) !== i);
  // Said the same way in every surah, so a survey can count them together.
  if (missing.length === 1 && missing[0] === ayat) problems.push("no timing for the last ayah");
  else if (missing.length) problems.push(`no timing for ${ayahList(missing)}`);
  if (extra.length) problems.push(`unexpected entries for ${ayahList(extra)}`);
  if (!missing.length && !extra.length && numbers.some((n, i) => n !== i + 1)) problems.push("ayat listed out of order");
  const starts = listed.map((e) => e.start_time);
  const back = listed.find((e, i) => i > 0 && e.start_time <= listed[i - 1]!.start_time);
  if (back) problems.push(`ayah ${back.ayah} starts no later than the one before it`);
  if (starts.some((at) => !Number.isInteger(at) || at < 0)) problems.push("a start that isn't a whole number of milliseconds from 0");
  if (problems.length) return { problems };
  if (listed.at(-1)!.end_time > fileMs + 1000) return { problems: ["timings run past the end of the file"] };
  return { starts, renumbered };
}

function ayahList(numbers: number[]): string {
  const shown = numbers.slice(0, 8).join(", ");
  return `${numbers.length === 1 ? "ayah" : "ayat"} ${shown}${numbers.length > 8 ? ` and ${numbers.length - 8} more` : ""}`;
}
