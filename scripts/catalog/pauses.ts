// Pauses in a recitation, from its loudness every 10 ms (envelope.ts), and the
// checks built on them: every ayah start should fall in a pause, and the
// basmala is found among the pauses before ayah 1.
//
// The numbers were set on three reciters' 6,236 starts each (docs/catalog.md):
// moving every start 3.7 s, which ought to break it, leaves 2% to 17% of them in
// a pause, against 92% to 99% unmoved.
import { FRAME_MS } from "./envelope.ts";

/** Shorter quiet spells are a stop consonant or a breath, not a pause. */
export const MIN_PAUSE_MS = 200;
/** A start this close to a pause counts as in it. */
export const NEAR_MS = 250;
/** A start with no pause this close is where the reciter joined two ayat. */
export const JOINED_MS = 2500;
const SMOOTH_FRAMES = 5;
/** A pause is measured against the loudest voice this near on either side… */
const NEAR_VOICE_MS = 1000;
/** …but never against less than the recording's speech minus this, which
 *  covers pauses longer than two seconds, where no voice is that near. */
const SOFT_VOICE_DB = 10;
/** Files shorter than this say too little about where a reciter's pauses lie. */
const DEPTH_FROM_MS = 3 * 60_000;

/** [start, end] in milliseconds. */
export type Pause = [number, number];

/** The levels averaged over 50 ms, so a single quiet frame inside a word doesn't count. */
export function smooth(levels: Float32Array): Float32Array {
  const power = levels.map((db) => 10 ** (db / 10));
  const out = new Float32Array(levels.length);
  const half = SMOOTH_FRAMES >> 1;
  for (let i = 0; i < levels.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(levels.length - 1, i + half); j++, n++) sum += power[j]!;
    out[i] = 10 * Math.log10(sum / n);
  }
  return out;
}

const speech = (levels: Float32Array) => percentile(levels, 0.95);

function percentile(values: ArrayLike<number>, p: number): number {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(p * (sorted.length - 1))]!;
}

/** How far each level sits below the voice around it, in dB. A reciter's voice
 *  rises and falls by 10 dB or more within a surah, so a soft passage measured
 *  against the whole recording would pass for a pause. */
export function belowVoice(levels: Float32Array): Float32Array {
  const floor = speech(levels) - SOFT_VOICE_DB;
  const reach = NEAR_VOICE_MS / FRAME_MS;
  const out = new Float32Array(levels.length);
  // The loudest level within reach, by a queue of indexes whose levels fall.
  const queue: number[] = [];
  let head = 0;
  for (let i = 0; i < levels.length + reach; i++) {
    if (i < levels.length) {
      while (queue.length > head && levels[queue.at(-1)!]! <= levels[i]!) queue.pop();
      queue.push(i);
    }
    const at = i - reach;
    if (at < 0) continue;
    while (queue[head]! < at - reach) head++;
    out[at] = levels[at]! - Math.max(levels[queue[head]!]!, floor);
  }
  return out;
}

/** The level that best splits values into two groups, such as speech and the
 *  rest (Otsu's method on half-dB steps from -100 to 0). */
export function split(levels: Float32Array): number {
  const counts = new Float64Array(201);
  for (const db of levels) counts[Math.min(200, Math.max(0, Math.round((db + 100) * 2)))]!++;
  let all = 0;
  for (let i = 0; i < counts.length; i++) all += i * counts[i]!;
  let below = 0;
  let belowSum = 0;
  let best = -1;
  let at = 0;
  for (let i = 0; i < counts.length; i++) {
    below += counts[i]!;
    belowSum += i * counts[i]!;
    const above = levels.length - below;
    if (!below || !above) continue;
    const between = below * above * (belowSum / below - (all - belowSum) / above) ** 2;
    if (between > best) {
      best = between;
      at = i;
    }
  }
  // Between the last half-dB step of the quieter group and the next.
  return (at + 0.5) / 2 - 100;
}

/** How far below his voice a reciter's pauses fall, in dB, from his longer
 *  recordings: the middle of their splits. One recording session shares its
 *  echo and its noise, and a short surah alone can't tell them from a pause. */
export function pauseDepth(recordings: Float32Array[]): number {
  const long = recordings.filter((levels) => levels.length * FRAME_MS >= DEPTH_FROM_MS);
  return percentile(
    (long.length ? long : recordings).map((levels) => -split(belowVoice(levels))),
    0.5,
  );
}

/** Spells at least MIN_PAUSE_MS long that stay `depth` dB or more below the voice around them. */
export function findPauses(levels: Float32Array, depth: number): Pause[] {
  const below = belowVoice(levels);
  const pauses: Pause[] = [];
  let start = -1;
  for (let i = 0; i <= levels.length; i++) {
    const isQuiet = i < levels.length && below[i]! < -depth;
    if (isQuiet && start < 0) start = i;
    if (!isQuiet && start >= 0) {
      if ((i - start) * FRAME_MS >= MIN_PAUSE_MS) pauses.push([start * FRAME_MS, i * FRAME_MS]);
      start = -1;
    }
  }
  return pauses;
}

/** How far `at` is from the nearest pause: 0 inside one, positive when the
 *  pause comes later, negative when it ended earlier. Infinity if there is none. */
export function offsetToPause(at: number, pauses: Pause[]): number {
  let low = 0;
  let high = pauses.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (pauses[mid]![1] < at) low = mid + 1;
    else high = mid;
  }
  const next = pauses[low];
  const previous = pauses[low - 1];
  if (next && next[0] <= at) return 0;
  const toNext = next ? next[0] - at : Infinity;
  const fromPrevious = previous ? at - previous[1] : Infinity;
  return toNext <= fromPrevious ? toNext : -fromPrevious;
}

export type Verdict = "pause" | "joined" | "off";

export function verdict(offset: number): Verdict {
  const distance = Math.abs(offset);
  if (distance <= NEAR_MS) return "pause";
  return distance > JOINED_MS ? "joined" : "off";
}

/** The constant shift, within ±3 s, that puts the most of a surah's starts in a
 *  pause, when it puts at least a quarter more of them there than no shift does:
 *  the sign that its timings were measured on another cut of the recording.
 *  Of the shifts that fit best, the middle one. */
export function betterShift(starts: number[], pauses: Pause[]): { shift: number; before: number; after: number } | null {
  const inPause = (shift: number) => starts.filter((at) => verdict(offsetToPause(at + shift, pauses)) === "pause").length;
  const counts = new Map<number, number>();
  for (let shift = -3000; shift <= 3000; shift += 50) counts.set(shift, inPause(shift));
  const most = Math.max(...counts.values());
  const before = counts.get(0)!;
  if ((most - before) / starts.length < 0.25) return null;
  const best = [...counts].filter(([, count]) => count === most).map(([shift]) => shift);
  return { shift: best[best.length >> 1]!, before: before / starts.length, after: most / starts.length };
}

/** Voice shorter than this is a click or a breath. */
const MIN_VOICE_MS = 300;
/** How far ahead of its voice the basmala starts, as mp3quran's ayah starts sit
 *  inside the pause before their ayah. */
const LEAD_MS = 200;

/** A stretch of voice, and where the pause before it began (0 at the start). */
type Voice = { start: number; stop: number; quietFrom: number };

/** The voice between the start of the recording and `end`. */
function voiceBefore(end: number, pauses: Pause[]): Voice[] {
  const voices: Voice[] = [];
  let from = 0;
  let quietFrom = 0;
  for (const [start, stop] of pauses) {
    if (start >= end) break;
    if (start > from) voices.push({ start: from, stop: start, quietFrom });
    from = stop;
    quietFrom = start;
  }
  if (from < end) voices.push({ start: from, stop: end, quietFrom });
  return voices.filter((v) => v.stop - v.start >= MIN_VOICE_MS);
}

/** How long the voice lasts from each stretch before ayah 1 up to ayah 1:
 *  what the basmala would take if it began there. */
function lengthsFrom(voices: Voice[]): number[] {
  const stop = voices.at(-1)?.stop ?? 0;
  return voices.map((v) => stop - v.start);
}

const misfit = (length: number, usual: number) => Math.abs(Math.log(length / usual));

/** A reciter's usual basmala, as the length of voice from its start up to ayah
 *  1, from the stretches of voice before ayah 1 in each of his surahs. The
 *  basmala's own length is among every surah's; an isti'adha's, or half a
 *  basmala split by a breath, only among some. So it is the length the most
 *  surahs have one within a quarter of. */
export function usualBasmala(surahs: { firstAyah: number; pauses: Pause[] }[]): number | null {
  const offered = surahs.map(({ firstAyah, pauses }) => lengthsFrom(voiceBefore(firstAyah, pauses)));
  const support = (length: number) => offered.filter((lengths) => lengths.some((l) => misfit(l, length) <= Math.log(1.25))).length;
  const ranked = offered.flat().map((length) => ({ length, support: support(length) }));
  const most = Math.max(0, ...ranked.map((r) => r.support));
  const best = ranked
    .filter((r) => r.support === most)
    .map((r) => r.length)
    .sort((a, b) => a - b);
  return best.length ? best[best.length >> 1]! : null;
}

/** Each stretch of voice before ayah 1 could begin the basmala, the ones
 *  before it being the isti'adha. The basmala is the one whose voice up to
 *  ayah 1 lasts closest to `usual`, the reciter's usual basmala. It starts a
 *  little ahead of its voice, inside the pause, as the ayat do. */
export function findBasmala(firstAyah: number, pauses: Pause[], usual: number): { at: number; lasts: number } | null {
  const voices = voiceBefore(firstAyah, pauses);
  if (!voices.length) return null;
  const lengths = lengthsFrom(voices);
  const best = lengths.reduce((a, length, i) => (misfit(length, usual) < misfit(lengths[a]!, usual) ? i : a), 0);
  const voice = voices[best]!;
  return { at: Math.max(voice.quietFrom, voice.start - LEAD_MS), lasts: lengths[best]! };
}
