import { hasBasmala, SURAHS } from "@bisawt/catalog";
import { seconds } from "./format.ts";

/** When an ayah is recited, as an aligner times it: [ayah, start, end] in milliseconds, at its voice. Ayah 0 is the
 *  basmala; an ayah recited twice is listed twice. */
export type AyahTiming = [ayah: number, start: number, end: number];

/** Where words were heard: `[start, end]` in milliseconds. */
export type Words = [start: number, end: number][];

/** A surah as an aligner times every pass of it: its entries in time order, and the words it heard in each, null
 *  where it times none (mp3quran's basmala). */
export type Timeline = { entries: AyahTiming[]; words: (Words | null)[] };

/** How far ahead of its voice an ayah starts. mp3quran's starts sit at the
 *  voice, so a tap there could clip the first consonant; this puts the start
 *  inside the pause before it. */
export const LEAD_MS = 200;

/** An entry timed inside an earlier one's span is a return within that ayah,
 *  which goes on where the return ends, when the next entry starts at least
 *  this long after. mp3quran times the two sayings of the ayah gone back from
 *  as one entry around the return. Its word timings show that ayah's voice
 *  coming back within 0.4 s of every such return's end (13 s in Husary's
 *  mujawwad) where the next entry starts 2.5 s or more later, and never where
 *  it starts within 1.1 s (9 December 2026, the 24 reciters in the catalog
 *  and the 6 prayer recordings). */
export const RESUME_MS = 2000;

/** One surah's timings in the catalog's shape, from mp3quran's (mp3quran.ts):
 *  when the basmala and each ayah are first recited, ayah 1 first, and every
 *  later pass, in time order.
 *
 *  - Each start is LEAD_MS ahead of its voice, or halfway back to the voice
 *    before it where the pause is shorter, so it never takes the end of the
 *    ayah before.
 *  - Ayah 0 is the basmala. Al-Fatihah's basmala is its ayah 1, and At-Tawbah
 *    has none; elsewhere the basmala is null where the reciter doesn't say it.
 *    Whatever comes before, such as the isti'adha, isn't timed.
 *  - An ayah the reciter goes back to is a later pass. An entry timed inside
 *    an earlier one is a return within that ayah, which goes on where it ends
 *    (RESUME_MS).
 *  - An ayah said again right after itself stays one pass: the same ayah is
 *    recited all through, and mp3quran's second entry often starts mid-ayah,
 *    at a phrase the reciter repeats, where a step back shouldn't land.
 *
 *  Anything else is a problem: a missing or unknown ayah, an ayah first
 *  recited no later than the one before it, the basmala recited again, going
 *  back twice in a row, or timings that end more than a second after the file
 *  does (`fileMs`, its playing time). */
export function surahTimings(
  entries: AyahTiming[],
  surah: number,
  fileMs: number,
): { basmala: number | null; ayat: number[]; again?: [number, number][] } | { problems: string[] } {
  const ayat = SURAHS[surah - 1]!.ayat;
  const passes = passesOf(entries).map(({ ayah, at }): [ayah: number, start: number] => [ayah, at]);
  const starts = new Map<number, number>();
  for (const [ayah, at] of passes) if (!starts.has(ayah)) starts.set(ayah, at);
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
  const later = passes.filter(([ayah, at]) => starts.get(ayah) !== at);
  if (later.some(([ayah]) => ayah === 0)) problems.push("the basmala recited again");
  // An imam goes back and recites on from there. Going back again before going on is mp3quran's alignment lost in
  // a stretch it can't follow: Al-Habdan's 37:51-53 and Ar-Rahman's refrain, Sahl Yassin's An-Nisa 53-64.
  const twice = passes.findIndex(([ayah], i) => i > 1 && ayah < passes[i - 1]![0] && passes[i - 1]![0] < passes[i - 2]![0]);
  if (twice >= 0) {
    const [a, b, c] = passes.slice(twice - 2, twice + 1).map(([n]) => n);
    problems.push(`goes back twice in a row, ayat ${a}, ${b}, ${c} at ${seconds(passes[twice]![1])}`);
  }
  if (passes.some(([, at], i) => i > 0 && at <= passes[i - 1]![1])) problems.push("a pass that starts no later than the one before it");
  if (passes.some(([, at]) => !Number.isInteger(at) || at < 0)) problems.push("a start that isn't a whole number of milliseconds from 0");
  if (Math.max(...entries.map(([, , end]) => end)) > fileMs + 1000) problems.push("timings run past the end of the file");
  if (problems.length) return { problems };
  const timings = { basmala: starts.get(0) ?? null, ayat: order.filter(([n]) => n > 0).map(([, at]) => at) };
  return later.length ? { ...timings, again: later } : timings;
}

/** A pass as the catalog has it: its ayah, its start, and where its voice begins, which a second opinion is held to. */
export type TimedPass = { ayah: number; at: number; voice: number };

/** The passes of a surah's entries, in time order, each starting ahead of its voice as surahTimings says. */
export function passesOf(entries: AyahTiming[]): TimedPass[] {
  const passes: TimedPass[] = [];
  const pass = (ayah: number, at: number, voice: number) => {
    if (passes.at(-1)?.ayah !== ayah) passes.push({ ayah, at, voice });
  };
  // Where the voice before stops: the furthest end so far, as a return can be timed inside the ayah it follows.
  let heard = 0;
  let sounding = 0;
  entries.forEach(([ayah, start, end], i) => {
    const gap = Math.max(0, start - heard);
    pass(ayah, start - Math.min(LEAD_MS, Math.floor(gap / 2)), start);
    if (end >= heard) [heard, sounding] = [end, ayah];
    else if ((entries[i + 1]?.[1] ?? Infinity) - end >= RESUME_MS) pass(sounding, end, end);
  });
  return passes;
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
