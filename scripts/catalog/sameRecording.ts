// Proves that two files hold the same recording on the same timeline, and
// measures how one maps onto the other: a better copy of a file mp3quran
// timed (replace.ts), or our re-encode of one (reencode.ts). mp3quran's
// timings then carry over. Each file is decoded whole to one 8 kHz channel,
// never by seeking, which is what goes wrong in the files this is for, and
// the copy is found in the original by normalised cross-correlation (as
// locate.py in the alignment test) near its start, its end, and every ten
// minutes between. The offsets must lie on one line, with a strong peak at
// each: no edit. The line may lean by a few parts per million, the clocks of
// a file resampled once (Abdul Basit's 11 kHz murattal on mp3quran runs 9 ppm
// apart from its 44.1 kHz copy, 84 ms over Al-Baqarah); timings move by it. A
// copy cut otherwise fails: Yasser Al-Dosari's An-Nisa on mp3quran lacks 0.3 s
// in three places that every other copy has.
import { spawn } from "node:child_process";

const RATE = 8000;
const FRAME = RATE / 100;
/** How far apart the two files' timelines may start, how long a stretch is compared at each place, and how far apart the places are at most. */
const SEARCH_S = 60;
const COARSE_S = 60;
const FINE_S = 10;
const EVERY_S = 600;
/**
 * The same recording in another encoding matches at 0.7 to 1.0 where its
 * voice is loudest: 0.86 and up from mp3quran's 32 kbps, 11 kHz files, 0.7 and
 * up in the hiss of a 1960s mujawwad recording; another recording under 0.12.
 * The offsets may stray from their line by less than an MP3 frame, and the line
 * lean by as much as a resampled file's clock, unless it moves no time by an
 * MP3 frame.
 */
export const SAME = { ncc: 0.5, residualMs: 15, driftPpm: 20 };

/** Where the copy sits against the original at one place: copy time = original time + offset, in ms. */
export type Check = { at: number; offset: number; ncc: number };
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
  return { ...line, checks, problems };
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

function decode(file: string): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    const chunks: Buffer[] = [];
    ffmpeg.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    ffmpeg.on("error", reject);
    ffmpeg.on("close", () => {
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
