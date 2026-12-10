// The pause check: every pass's start should fall in a pause in the recording
// (pauses.ts), or, where other aligners time the recording (secondOpinion.ts),
// be confirmed by one. A reciter who fails it is left out; see docs/catalog.md.
import { finePercent, percent, seconds, surahName } from "./format.ts";
import type { Timing } from "@bisawt/catalog";
import { betterShift, offsetToPause, verdict, type Pause, type Verdict } from "./pauses.ts";
import { passesOf, type AyahTiming } from "./timings.ts";

/** A pass's start, how far it is from a pause and what that makes it, and whether an opinion that times it agrees on
 *  it (null where none times it). */
export type Start = {
  surah: number;
  ayah: number;
  /** A later pass of its ayah. */
  again: boolean;
  at: number;
  offset: number;
  verdict: Verdict;
  agreed: boolean | null;
  /** Whether it would be in a pause moved CONTROL_SHIFT_MS. */
  control: boolean;
};

/** Moving every start this far should leave few in a pause: how much the check proves for a recording. */
export const CONTROL_SHIFT_MS = 3700;

/** Every pass's start in a surah's entries, each ayah's first and each later one, but the basmala's. `agrees` says
 *  whether an opinion agrees on a pass, by its voice. */
export function startsIn(
  surah: number,
  entries: AyahTiming[],
  pauses: Pause[],
  agrees: (ayah: number, voice: number) => boolean | null,
): Start[] {
  const seen = new Set<number>();
  return passesOf(entries).flatMap(({ ayah, at, voice }): Start[] => {
    if (ayah === 0) return [];
    const again = seen.has(ayah);
    seen.add(ayah);
    const offset = offsetToPause(at, pauses);
    const control = verdict(offsetToPause(at + CONTROL_SHIFT_MS, pauses)) === "pause";
    return [{ surah, ayah, again, at, offset, verdict: verdict(offset), agreed: agrees(ayah, voice), control }];
  });
}

/** In a pause, or agreed on by an opinion. */
export const isConfirmed = (s: Pick<Start, "verdict" | "agreed">) => s.verdict === "pause" || s.agreed === true;
/** Off a pause, and no opinion agrees on it: a start a listener would see lit early or late. */
const isError = (s: Start) => s.verdict === "off" && !isConfirmed(s);

/** How many of these starts are each thing the check counts; `agreed`, those an opinion agrees on. */
export function tally(starts: Start[]) {
  const count = (which: (s: Start) => boolean) => starts.filter(which).length;
  return {
    total: starts.length,
    inPause: count((s) => s.verdict === "pause"),
    joined: count((s) => s.verdict === "joined"),
    off: count((s) => s.verdict === "off"),
    control: count((s) => s.control),
    timedByOpinion: count((s) => s.agreed !== null),
    agreed: count((s) => s.agreed === true),
    confirmed: count(isConfirmed),
    errors: count(isError),
  };
}

/** A surah whose starts all fit the pauses better moved by `shift` ms (surahShift). */
export type Shift = { surah: number; shift: number };

/** The shift that puts more of a surah's starts in a pause (betterShift), if any, of those that keep its timeline in the
 *  file: from its first pass, the basmala too, to the file's end. */
export const surahShift = (starts: Start[], pauses: Pause[], timing: Timing, duration: number) =>
  betterShift(
    starts.map(({ at }) => at),
    pauses,
    [timing.basmala ?? Infinity, duration],
  );

/** The second opinions' check holds a recording they time at least half of; one they time in a few surahs, as our
 *  own alignment does, is held to the pause check. */
const OPINIONS_TIME = 0.5;

/** Where no opinion times most of a recording: a start "off" a pause (one is near, but the start isn't in it) is a
 *  timing error a listener sees as the light moving early or late; joined ayat are allowed, but too few starts in a
 *  pause leave the timings unchecked. Set on 9 December 2026 from the first 21 reciters, where the passing ones had
 *  93% or more in a pause and 2.5% or fewer off. */
const PAUSED = { inPause: 0.9, off: 0.03 };

/** Where they do: a start is confirmed in a pause or where an opinion agrees on it. Set on 9 December 2026 from the 24
 *  reciters then in the catalog, where the least confirmed had 99.4% and the most errors were Abdullah Basfar's 23
 *  of 6,236 (0.37%). `share` is also what a surah taken whole from another aligner is held to (repairs.ts). */
export const CONFIRMED = { share: 0.98, errors: 0.0037 };

/** A surah whose starts all fit better moved by over 1.5 s is wrong throughout, as Al-Ikhlas half a second late is
 *  not, unless the opinions that time it agree with nearly all its starts as they are (our own alignment of a
 *  surah, where nothing else times the recording). */
const SHIFT = { ms: 1500, agreed: 0.98 };

/** What keeps a recording's timings out of the catalog, by the pause check, from its starts and its shifted surahs. */
export function pauseCheckProblems(starts: Start[], shifts: Shift[]): string[] {
  const { total, inPause, off, timedByOpinion, confirmed, errors } = tally(starts);
  if (!total) return [];
  const shifted = shifts.flatMap(({ surah, shift }) => {
    const inSurah = starts.filter((s) => s.surah === surah);
    const agreed = inSurah.filter((s) => s.agreed === true).length;
    return Math.abs(shift) > SHIFT.ms && agreed < SHIFT.agreed * inSurah.length ? [{ surah, shift, agreed, of: inSurah.length }] : [];
  });
  const fits = ({ surah, shift }: Shift) =>
    `pause check: ${surahName(surah)} fits better with every start ${seconds(Math.abs(shift))} ${shift > 0 ? "later" : "earlier"}`;
  const problems: string[] = [];
  if (timedByOpinion >= OPINIONS_TIME * total) {
    if (confirmed < CONFIRMED.share * total)
      problems.push(`pause check: ${finePercent(confirmed / total)} of starts confirmed, under ${finePercent(CONFIRMED.share)}`);
    if (errors > CONFIRMED.errors * total)
      problems.push(
        `pause check: ${errors} starts (${finePercent(errors / total)}) off a pause with no opinion agreeing, over ${finePercent(CONFIRMED.errors)}`,
      );
    for (const s of shifted) problems.push(`${fits(s)}, and the second opinion agrees on only ${s.agreed} of its ${s.of} starts`);
  } else {
    if (inPause < PAUSED.inPause * total)
      problems.push(`pause check: ${percent(inPause / total)} of starts in a pause, under ${percent(PAUSED.inPause)}`);
    if (off > PAUSED.off * total) problems.push(`pause check: ${percent(off / total)} of starts off a pause, over ${percent(PAUSED.off)}`);
    problems.push(...shifted.map(fits));
  }
  return problems;
}
