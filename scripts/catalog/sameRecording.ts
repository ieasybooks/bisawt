// Proves that two files hold the same recording on the same timeline, and
// measures how one maps onto the other: a better copy of a file mp3quran
// timed (replace.ts), or our re-encode of one (reencode.ts). mp3quran's
// timings then carry over. Each file is decoded whole to one 8 kHz channel,
// never by seeking, which is what goes wrong in the files this is for, and
// the copy is found in the original by normalised cross-correlation near its
// start, its end, and every ten minutes between. The offsets must lie on one line, with a strong peak at
// each: no edit. The line may lean by a few parts per million, the clocks of
// a file resampled once (Abdul Basit's 11 kHz murattal on mp3quran runs 9 ppm
// apart from its 44.1 kHz copy, 84 ms over Al-Baqarah); timings move by it. A
// copy cut otherwise fails: Yasser Al-Dosari's An-Nisa on mp3quran lacks 0.3 s
// in three places that every other copy has. And neither file may have voice
// beyond the stretch the two share: a copy that ends before the last ayah does
// lacks it, and one with an outro or a dua after it would keep that ayah lit
// all through. Nor may either have voice the other lacks in any second within
// it: a copy muted or blanked in places.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { clock, seconds } from "./format.ts";
import { CACHE } from "./paths.ts";

const RATE = 8000;
const FRAME = RATE / 100;
/** How far apart the two files' timelines may start, how long a stretch is compared at each place (coarsely, then to
 *  the sample over its loudest FINE_S), and how far apart the places are at most. */
const SEARCH_S = 60;
const COARSE_S = 60;
const FINE_S = 10;
const EVERY_S = 600;
/**
 * The same recording in another encoding matches at 0.7 to 1.0 where its
 * voice is loudest: 0.86 and up from mp3quran's 32 kbps, 11 kHz files, 0.7 and
 * up in the hiss of a 1960s mujawwad recording; another recording under 0.12.
 * The offsets may stray from their line by less than an MP3 frame, and the line
 * lean by as much as a resampled file's clock, or more where that moves no
 * time by more than `residualMs` over the file.
 */
const SAME = { ncc: 0.5, residualMs: 15, driftPpm: 20 };

/**
 * Beyond the stretch the two files share, each one's loudest 50 ms must stay
 * `quietDb` below its speech, where that is longer than `edgeMs`, the two MP3
 * frames an encoder's delay and padding take. Over the 583 files the catalog
 * served in place of mp3quran's or QUA's on 9 December 2026, it was 31 dB below
 * or more (Abdul Basit's archive.org copies end up to 0.9 s before mp3quran's
 * files, where those are 36 dB below his speech or more).
 */
const ENDS = { quietDb: 20, edgeMs: 50 };

/**
 * Within the stretch the two share, each `windowMs` where one file has voice
 * (as beyond the ends) must have it in the other: a copy muted or blanked in
 * places lacks those ayat, and the places compare matches at, from a minute in
 * and ten minutes apart, can miss it. The other lacks it where its loudest 50
 * ms there, give or take ENDS.edgeMs, stays `lackDb` below its speech, 10 dB
 * under what counts as voice, so a soft passage just above the line in one
 * file and just below it in the other isn't taken for one missing. On 13
 * December 2026, in six of Abdul Basit's archive.org copies and five
 * re-encodes, where one file had voice the other was 19.5 dB below its speech
 * at most; a copy muted for seconds is 45 dB below. The windows start every
 * `stepMs`, so one, its 50 ms either side and the 10 ms frames they round out
 * to, lies wholly in any silence of windowMs, 120 ms and a step, 1.17 s,
 * wherever it falls: every silence of 1.2 s or more is found. One second
 * apart, a mute from 1.1 to 2.9 s filled none of them, and a tenth of a second
 * apart, one of 1.2 s 5 ms off their grid.
 */
const INSIDE = { lackDb: 30, windowMs: 1000, stepMs: 50 };

/** Where the copy sits against the original at one place: copy time = original time + offset, in ms. */
type Check = { at: number; offset: number; ncc: number };
/** Copy time = original time + offset + drift (parts per million) of the original time. */
export type Mapping = { offset: number; drift: number };

export const mapTime = (ms: number, { offset, drift }: Mapping) => Math.round(ms + offset + (drift * ms) / 1e6);

export async function compare(original: string, copy: string): Promise<Mapping & { checks: Check[]; problems: string[] }> {
  const [a, b] = await Promise.all([decode(original), decode(copy)]);
  const seconds = Math.min(a.length, b.length) / RATE;
  // The search reaches back and forth from each place, so the first starts that far in, and the last ends that far from the end.
  const reach = Math.min(SEARCH_S, seconds / 4);
  const span = Math.min(COARSE_S, (seconds - 2 * reach) / 3);
  const length = seconds - 2 * reach - span;
  const count = Math.max(3, Math.ceil(length / EVERY_S) + 1);
  const places = Array.from({ length: count }, (_, i) => reach + (length * i) / (count - 1));
  const [ea, eb] = [envelope(a), envelope(b)];
  const fineS = Math.min(FINE_S, span);
  const checks = places.map((from) => {
    const lag = coarseLag(ea, eb, Math.round(from * 100), Math.round(span * 100), Math.round(reach * 100));
    // Matched where the voice is loudest: in a long pause the encoder's noise is all there is to match.
    const at = loudest(ea, Math.round(from * 100), Math.round(span * 100), Math.round(fineS * 100));
    return fine(a, b, Math.round((at / 100 + fineS / 2) * RATE), Math.round(fineS * RATE), lag * FRAME);
  });
  return { ...mapping(checks, seconds), checks };
}

/** The line through the places a copy was found at (compare's), and what keeps the copy from being the original on
 *  that line: a weak match at any place, or places off one line; `seconds`, how long the shorter file is. */
export function mapping(checks: Check[], seconds: number): Mapping & { problems: string[] } {
  const line = fit(checks);
  const problems: string[] = [];
  const weak = checks.filter((c) => c.ncc < SAME.ncc);
  if (weak.length)
    problems.push(
      `not the same recording: at ${weak.map((c) => `${(c.at / 1000).toFixed(0)} s`).join(", ")} the copy matches only ${weak.map((c) => c.ncc.toFixed(2)).join(", ")}, under ${SAME.ncc}`,
    );
  const strayed = Math.max(...checks.map((c) => Math.abs(c.offset - (line.offset + (line.drift * c.at) / 1e6))));
  const moved = Math.abs(line.drift * seconds) / 1000;
  if (strayed > SAME.residualMs || (Math.abs(line.drift) > SAME.driftPpm && moved > SAME.residualMs))
    problems.push(
      `not one timeline: the copy sits ${checks.map((c) => `${Math.round(c.offset)} ms at ${(c.at / 1000).toFixed(0)} s`).join(", ")} from the original`,
    );
  return { ...line, problems };
}

/** Voice in either file that the other lacks, on `line` (compare's): beyond the stretch the two share, what the copy
 *  lacks of the original, or adds to it, at either end; and within it, in any second (INSIDE). Each file is decoded
 *  whole, as compare does. */
export async function unshared(originalFile: string, copyFile: string, line: Mapping): Promise<string[]> {
  const [original, copy] = (await Promise.all([decode(originalFile), decode(copyFile)])).map(envelope) as [Float32Array, Float32Array];
  const [o, c] = [heard(original), heard(copy)];
  const scale = 1 + line.drift / 1e6;
  const [originalMs, copyMs] = [original.length * 10, copy.length * 10];
  // The original's times that fall before the copy's start and after its end, and the copy's the other way round.
  const [copyStarts, copyEnds] = [-line.offset / scale, (copyMs - line.offset) / scale];
  const [originalStarts, originalEnds] = [line.offset, originalMs * scale + line.offset];
  const problems: string[] = [];
  const lacks = [
    ["first", 0, copyStarts],
    ["last", copyEnds, originalMs],
  ] as const;
  for (const [end, from, to] of lacks)
    if (o.voiced(from, to)) problems.push(`the copy lacks the original's voice: its ${end} ${seconds(to - from)}`);
  const adds = [
    ["before it starts", 0, originalStarts],
    ["after it ends", originalEnds, copyMs],
  ] as const;
  for (const [where, from, to] of adds)
    if (c.voiced(from, to)) problems.push(`the copy adds voice the original lacks: ${seconds(to - from)} ${where}`);
  // Within the shared stretch, on the original's clock.
  const toCopy = (ms: number) => ms * scale + line.offset;
  const lacking: [number, number][] = [];
  const adding: [number, number][] = [];
  const [from, to] = [Math.max(0, copyStarts), Math.min(originalMs, copyEnds)];
  for (let at = from; at < to; at += INSIDE.stepMs) {
    const end = Math.min(to, at + INSIDE.windowMs);
    const [copyAt, copyEnd] = [toCopy(at), toCopy(end)];
    if (o.voiced(at, end) && c.silent(copyAt - ENDS.edgeMs, copyEnd + ENDS.edgeMs)) lacking.push([at, end]);
    if (c.voiced(copyAt, copyEnd) && o.silent(at - ENDS.edgeMs, end + ENDS.edgeMs)) adding.push([at, end]);
  }
  for (const [start, end] of joined(lacking)) problems.push(`the copy lacks the original's voice from ${clock(start)} to ${clock(end)}`);
  for (const [start, end] of joined(adding)) problems.push(`the copy adds voice the original lacks from ${clock(start)} to ${clock(end)}`);
  return problems;
}

/** Stretches in order that meet or overlap, as one. */
function joined(stretches: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [start, end] of stretches) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** Whether a copy is the original's recording, by compare and unshared, and the line it maps on. Both decode the two
 *  files whole, minutes for a long surah, so each verdict is kept in ~/.cache/bisawt/matches by the two checksums and
 *  the marks it was judged by: a new mark for the voice leaves the lines measured before. The measuring itself (RATE,
 *  SEARCH_S and the rest) isn't in the key: a change to it needs one. */
export async function sameRecording(
  original: string,
  originalSha256: string,
  copy: string,
  copySha256: string,
): Promise<Mapping & { problems: string[] }> {
  const marks = (of: object) => createHash("sha256").update(JSON.stringify(of)).digest("hex").slice(0, 8);
  const line = await kept(`${originalSha256}.${copySha256}.${marks(SAME)}.json`, () => compare(original, copy));
  const voice = await kept(`${originalSha256}.${copySha256}.voice.${marks({ ENDS, INSIDE })}.json`, () => unshared(original, copy, line));
  return { ...line, problems: [...line.problems, ...voice] };
}

async function kept<T>(name: string, make: () => Promise<T>): Promise<T> {
  const file = join(CACHE, "matches", name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const made = await make();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(made));
  return made;
}

/** Whether the loudest 50 ms of `envelope` (a level every 10 ms) between two times (ms) is within ENDS.quietDb of the
 *  file's speech, its 95th percentile, where they are more than ENDS.edgeMs apart. */
export const voiced = (envelope: Float32Array, from: number, to: number) => heard(envelope).voiced(from, to);

/** A file's loudness (`envelope`), as voice and silence: between two times (ms), whether its loudest 50 ms is voice
 *  (voiced) or stays INSIDE.lackDb below its speech (silent). */
function heard(envelope: Float32Array) {
  const speech = Float64Array.from(envelope).sort()[Math.floor(0.95 * (envelope.length - 1))]!;
  const power = Float64Array.from(envelope, (db) => 10 ** (db / 10));
  const frames = (from: number, to: number): [number, number] => [
    Math.max(0, Math.floor(from / 10)),
    Math.min(envelope.length, Math.ceil(to / 10)),
  ];
  /** The loudest 50 ms between two frames, in dB; -Infinity where there is nothing. */
  const loudest = (first: number, last: number) => {
    let most = -Infinity;
    for (let i = first; i < last; i++) {
      let sum = 0;
      const n = Math.min(last, i + 5) - i;
      for (let j = i; j < i + n; j++) sum += power[j]!;
      most = Math.max(most, 10 * Math.log10(sum / n));
    }
    return most;
  };
  return {
    voiced(from: number, to: number) {
      const [first, last] = frames(from, to);
      return (last - first) * 10 > ENDS.edgeMs && loudest(first, last) > speech - ENDS.quietDb;
    },
    silent: (from: number, to: number) => loudest(...frames(from, to)) < speech - INSIDE.lackDb,
  };
}

/** How much of a later pass is looked for in an earlier one: its loudest stretch this long, or all of it, if half a
 *  second or more. */
const REPEAT_S = 3;

/** A later pass that is the very audio of an earlier pass of its ayah: from `at` to `end`, a copy of the pass at `of`. */
export type Repeat = { ayah: number; at: number; end: number; of: number; ncc: number };

/**
 * Later passes whose audio is the same performance as an earlier pass of their
 * ayah: a file that repeats a stretch of itself, not a reciter going back.
 * Ibrahim Al-Dosari's Ibrahim on mp3quran holds ayat 1 to 27 four times over.
 * A reciter's second recitation of an ayah is a new performance, which matches
 * the first as another recording does; a stretch copied matches it as the same
 * recording does (SAME.ncc). The loudest REPEAT_S of each later pass is looked
 * for in each earlier pass of its ayah, from a second before it to a second
 * after. `passes` are a surah's (the catalog's `passes`), in time order; each
 * lasts until the next starts, the last until `end`.
 */
export async function repeatedPasses(file: string, passes: { ayah: number; start: number }[], end: number): Promise<Repeat[]> {
  const samples = await decode(file);
  const levels = envelope(samples);
  const frame = (ms: number) => Math.max(0, Math.min(levels.length, Math.round(ms / 10)));
  const until = (i: number) => passes[i + 1]?.start ?? end;
  const found: Repeat[] = [];
  passes.forEach(({ ayah, start }, i) => {
    const [from, to] = [frame(start), frame(until(i))];
    const length = Math.min(REPEAT_S * 100, to - from);
    if (ayah === 0 || length < 50) return;
    const window = loudest(levels, from, to - from, length);
    for (const [j, earlier] of passes.entries()) {
      if (j >= i || earlier.ayah !== ayah) continue;
      const [first, last] = [frame(earlier.start - 1000), frame(until(j) + 1000)];
      let best = -Infinity;
      let at = first;
      for (let k = first; k + length <= last; k++) {
        const score = ncc(levels, window, levels, k, length);
        if (score > best) [best, at] = [score, k];
      }
      if (!Number.isFinite(best)) continue;
      const match = fine(samples, samples, (window + length / 2) * FRAME, length * FRAME, (at - window) * FRAME);
      if (match.ncc < SAME.ncc) continue;
      found.push({ ayah, at: start, end: until(i), of: earlier.start, ncc: match.ncc });
      break;
    }
  });
  return found;
}

/** The least-squares line through the offsets. */
function fit(checks: Check[]): Mapping {
  const n = checks.length;
  const mt = checks.reduce((sum, c) => sum + c.at, 0) / n;
  const mo = checks.reduce((sum, c) => sum + c.offset, 0) / n;
  const tt = checks.reduce((sum, c) => sum + (c.at - mt) ** 2, 0);
  const slope = tt ? checks.reduce((sum, c) => sum + (c.at - mt) * (c.offset - mo), 0) / tt : 0;
  return { offset: mo - slope * mt, drift: slope * 1e6 };
}

/** A file's audio as one 8 kHz channel. A decode that fails is an error, not a short file: a short one would read as
 *  another recording, and be kept as that. */
function decode(file: string): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    let errors = "";
    ffmpeg.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    ffmpeg.stderr.on("data", (chunk: Buffer) => (errors += chunk));
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) => {
      if (code) return reject(new Error(`decoding ${file}: ${errors.trim() || `ffmpeg exited with code ${code}`}`));
      const all = Buffer.concat(chunks);
      resolve(new Float32Array(all.buffer, all.byteOffset, Math.floor(all.byteLength / 4)));
    });
  });
}

/** Loudness every 10 ms, in dB, floored 50 dB under the loudest so silence weighs no more than a soft passage. */
function envelope(samples: Float32Array): Float32Array {
  const out = new Float32Array(Math.floor(samples.length / FRAME));
  let loudest = -Infinity;
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let j = i * FRAME; j < (i + 1) * FRAME; j++) sum += samples[j]! * samples[j]!;
    out[i] = 10 * Math.log10(sum / FRAME + 1e-12);
    loudest = Math.max(loudest, out[i]!);
  }
  return out.map((db) => Math.max(db, loudest - 50));
}

/** Where, in 10 ms frames, the loudest `length` of `envelope[from, from + span)` starts. */
function loudest(envelope: Float32Array, from: number, span: number, length: number): number {
  let sum = 0;
  for (let i = from; i < from + length; i++) sum += envelope[i]!;
  let best = sum;
  let at = from;
  for (let i = from + length; i < from + span; i++) {
    sum += envelope[i]! - envelope[i - length]!;
    if (sum > best) [best, at] = [sum, i - length + 1];
  }
  return at;
}

/** The lag, in 10 ms frames and within `reach`, at which `b` best matches `a[from, from + length)`. */
function coarseLag(a: Float32Array, b: Float32Array, from: number, length: number, reach: number): number {
  let best = -Infinity;
  let at = 0;
  for (let lag = -reach; lag <= reach; lag++) {
    if (from + lag < 0 || from + lag + length > b.length || from + length > a.length) continue;
    const score = ncc(a, from, b, from + lag, length);
    if (score > best) [best, at] = [score, lag];
  }
  return at;
}

/** The offset to the sample, within 25 ms of the coarse lag, over `length` samples around a place in the original. */
function fine(a: Float32Array, b: Float32Array, center: number, length: number, lag: number): Check {
  const from = Math.max(0, Math.min(center - (length >> 1), a.length - length));
  let best = -Infinity;
  let at = lag;
  for (let l = lag - 200; l <= lag + 200; l++) {
    if (from + l < 0 || from + l + length > b.length) continue;
    const score = ncc(a, from, b, from + l, length);
    if (score > best) [best, at] = [score, l];
  }
  return { at: Math.round((from / RATE) * 1000), offset: (at / RATE) * 1000, ncc: best };
}

function ncc(a: Float32Array, i: number, b: Float32Array, j: number, n: number): number {
  let sa = 0;
  let sb = 0;
  for (let k = 0; k < n; k++) [sa, sb] = [sa + a[i + k]!, sb + b[j + k]!];
  const [ma, mb] = [sa / n, sb / n];
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let k = 0; k < n; k++) {
    const x = a[i + k]! - ma;
    const y = b[j + k]! - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return ab / Math.sqrt(aa * bb || 1);
}
