// Mending what an aligner got wrong, from what two others agree on. See
// docs/catalog.md ("Repairs").
import type { AyahTiming } from "./mp3quran.ts";
import { NEAR_MS } from "./pauses.ts";
import { passesOf } from "./timings.ts";

/** Where the opinions hear an ayah first begin, when there are at least two and they agree with each other: within
 *  NEAR_MS, each less its own way of placing a start. Their mean, or null. */
export function agreedStart(heard: number[][]): number | null {
  const firsts = heard.map((ats) => ats[0]);
  if (firsts.length < 2 || firsts.some((at) => at === undefined)) return null;
  const ats = firsts as number[];
  if (Math.max(...ats) - Math.min(...ats) > NEAR_MS) return null;
  return Math.round(ats.reduce((sum, at) => sum + at, 0) / ats.length);
}

/**
 * Takes the opinions' start for an ayah where the aligner's is off a pause, no
 * opinion agrees with it, and every opinion agrees with each other on another
 * start, which is in a pause. Alafasy's 8:64: v4's start is off a pause, and
 * QUA and voltarostudio both hear the ayah begin 1.2 s earlier, in one. Only
 * each ayah's first recitation is mended: one opinion (QUA) times later
 * passes, and one can't outvote the aligner.
 */
export function opinionStarts(
  entries: AyahTiming[],
  check: {
    verdict: (at: number) => "pause" | "joined" | "off";
    agrees: (ayah: number, voice: number) => boolean | null;
    heard: (ayah: number) => number[][];
  },
): { entries: AyahTiming[]; taken: { ayah: number; from: number; to: number }[] } {
  let mended = entries;
  const taken: { ayah: number; from: number; to: number }[] = [];
  const seen = new Set<number>();
  for (const pass of passesOf(entries)) {
    if (seen.has(pass.ayah)) continue;
    seen.add(pass.ayah);
    if (pass.ayah === 0 || check.verdict(pass.at) !== "off" || check.agrees(pass.ayah, pass.voice)) continue;
    const voice = agreedStart(check.heard(pass.ayah));
    const i = mended.findIndex(([ayah]) => ayah === pass.ayah);
    if (voice === null || i < 0) continue;
    // Still between the entries either side of it.
    if (voice <= (mended[i - 1]?.[1] ?? -Infinity) || voice >= (mended[i + 1]?.[1] ?? Infinity)) continue;
    const tried = mended.with(i, [pass.ayah, voice, Math.max(voice, mended[i]![2])]);
    const start = passesOf(tried).find((p) => p.ayah === pass.ayah)!.at;
    if (check.verdict(start) !== "pause") continue;
    mended = tried;
    taken.push({ ayah: pass.ayah, from: pass.voice, to: voice });
  }
  return { entries: mended, taken };
}

/** A surah's timeline taken whole from another aligner (QUA), on the recording's aligner's reference: less that
 *  aligner's own difference from it, measured on the other surahs (secondOpinion.ts's `offset`). QUA hears an ayah
 *  begin 40 to 290 ms before v4 does, so its starts, put 200 ms ahead of its voice, would sit that much earlier than
 *  the reciter's others. */
export const onAlignersReference = (entries: AyahTiming[], offset: number): AyahTiming[] =>
  entries.map(([ayah, start, end]) => [ayah, start - offset, end - offset]);
