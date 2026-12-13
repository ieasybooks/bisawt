// Pauses in a recitation, from its levels (envelope.ts), and the check
// built on them: every ayah start should fall in a pause.
//
// The numbers were set on three reciters' 6,236 starts each (docs/catalog.md):
// moving every start 3.7 s, which ought to break it, leaves 2% to 17% of them in
// a pause, against 92% to 99% unmoved.
import { FRAME_MS } from "./envelope.ts";

/** Shorter quiet spells are a stop consonant or a breath, not a pause. */
const MIN_PAUSE_MS = 200;
/** A start this close to a pause counts as in it. */
export const NEAR_MS = 250;
/** A start with no pause this close is where the reciter joined two ayat. */
export const JOINED_MS = 2500;
/** A pause is measured against the loudest voice this near on either side… */
const NEAR_VOICE_MS = 1000;
/** …but never against less than the recording's speech minus this, which
 *  covers pauses longer than two seconds, where no voice is that near. */
const SOFT_VOICE_DB = 10;
/** Files shorter than this say too little about where a reciter's pauses lie. */
const DEPTH_FROM_MS = 3 * 60_000;

/** [start, end] in milliseconds. */
export type Pause = [number, number];

const speech = (levels: Float32Array) => percentile(levels, 0.95);

/** A recitation's speech reaches at least this, in dB below full scale. Over the catalog's 6,270 files on 13 December
 *  2026 it was -14 dB in the middle and -32.5 dB at the quietest (Idrees Abkar's Ya-Sin); digital silence is -100 dB
 *  (envelope.ts). Its starts would pass the pause check as joined, so the file is turned away here. */
const AUDIBLE_DB = -45;

/** Why a file holds no recitation to hear: its speech, by its levels, is silence or near it. Null if it holds some. */
export function inaudible(levels: Float32Array): string | null {
  const db = levels.length ? speech(levels) : -Infinity;
  return db < AUDIBLE_DB ? `no recitation to hear: its speech is at ${Math.round(db)} dB, under ${AUDIBLE_DB} dB` : null;
}

function percentile(values: ArrayLike<number>, p: number): number {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(p * (sorted.length - 1))]!;
}

/** How far each level sits below the voice around it, in dB. A reciter's voice
 *  rises and falls by 10 dB or more within a surah, so a soft passage measured
 *  against the whole recording would pass for a pause. */
function belowVoice(levels: Float32Array): Float32Array {
  const floor = speech(levels) - SOFT_VOICE_DB;
  const reach = NEAR_VOICE_MS / FRAME_MS;
  const out = new Float32Array(levels.length);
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
function split(levels: Float32Array): number {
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
 *  Of the shifts that fit best, the middle one. Only shifts that keep the surah's
 *  timeline in the file count: from its first pass, the basmala too (`within`'s
 *  start), to its end. Timings from another cut that are late by some amount
 *  still have every voice they time at or after the file's start, so a real
 *  shift never needs one before it; a short surah whose pauses come every few
 *  seconds can fit one by chance (Al-Qatami's Quraysh, its ayah 1 at the file's
 *  first moment, fits 2.5 s earlier). */
export function betterShift(
  starts: number[],
  pauses: Pause[],
  within: [from: number, to: number],
): { shift: number; before: number; after: number } | null {
  const inPause = (shift: number) => starts.filter((at) => verdict(offsetToPause(at + shift, pauses)) === "pause").length;
  const [first, last] = [Math.min(within[0], ...starts), Math.max(...starts)];
  const counts = new Map<number, number>();
  for (let shift = -3000; shift <= 3000; shift += 50) if (first + shift >= 0 && last + shift < within[1]) counts.set(shift, inPause(shift));
  const most = Math.max(...counts.values());
  const before = counts.get(0)!;
  if ((most - before) / starts.length < 0.25) return null;
  const best = [...counts].filter(([, count]) => count === most).map(([shift]) => shift);
  return { shift: best[best.length >> 1]!, before: before / starts.length, after: most / starts.length };
}
