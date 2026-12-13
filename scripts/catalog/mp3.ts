// Reads an MP3's frame headers, so the builder can turn away files the app
// can't seek in exactly or that sound poor. Players find a time in an MP3 by
// arithmetic on its bitrate when the bitrate is constant; in a variable-bitrate
// file they guess from a coarse table, and in a two-hour surah that lands
// seconds away from the ayah the listener tapped.

/** Below these, MP3 cuts the treble the recitation's letters are told apart by
 *  (sīn from shīn, the hiss of ṣād): an encoder at 48 kbps keeps nothing above
 *  about 10 kHz, and a 16 kHz file nothing above 8 kHz. */
const MIN_KBPS = 64;
const MIN_SAMPLE_RATE = 22_050;
/** How far a seek by arithmetic may land from where it aims, at worst, in milliseconds. */
const MAX_SEEK_ERROR_MS = 100;

export type Mp3Scan = {
  /** Audio frames read, and how many had each bitrate, in kbps. */
  frames: number;
  bitrates: Map<number, number>;
  sampleRate: number;
  channels: 1 | 2;
  /** "Xing" marks a variable-bitrate file, "Info" a constant one (both LAME's). */
  tag: "Xing" | "Info" | "VBRI" | null;
  /** Where the first frame starts, the bytes in the frames read, and the bytes the scan found between frames. */
  audioStart: number;
  audioBytes: number;
  junk: number;
  /** Playing time of the frames read. */
  ms: number;
  /** How far the frames read play past their bytes at each frame's bitrate, at most and at least, in ms, taken
   *  after each frame: where a seek by arithmetic lands in a constant-bitrate file, late or early (unpaddedMs). */
  drift: { most: number; least: number };
};

const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

type Header = { kbps: number; sampleRate: number; channels: 1 | 2; length: number; samples: number; mpeg1: boolean };

/** A Layer III frame header at `at`, or null. Free-format and reserved values count as no frame. */
function frameHeader(bytes: Uint8Array, at: number): Header | null {
  if (at + 4 > bytes.length) return null;
  const b1 = bytes[at + 1]!;
  const b2 = bytes[at + 2]!;
  if (bytes[at] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 3;
  if (version === 1 || ((b1 >> 1) & 3) !== 1) return null;
  const mpeg1 = version === 3;
  const kbps = (mpeg1 ? KBPS_V1 : KBPS_V2)[b2 >> 4];
  const sampleRate = RATES[version]![(b2 >> 2) & 3];
  if (!kbps || !sampleRate) return null;
  const samples = mpeg1 ? 1152 : 576;
  const length = Math.floor(((samples / 8) * kbps * 1000) / sampleRate) + ((b2 >> 1) & 1);
  return { kbps, sampleRate, channels: bytes[at + 3]! >> 6 === 3 ? 1 : 2, length, samples, mpeg1 };
}

/** How many bytes an ID3v2 tag at the start takes, or 0. */
export function id3Size(bytes: Uint8Array): number {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  const size = ((bytes[6]! & 0x7f) << 21) | ((bytes[7]! & 0x7f) << 14) | ((bytes[8]! & 0x7f) << 7) | (bytes[9]! & 0x7f);
  return 10 + size + (bytes[5]! & 0x10 ? 10 : 0);
}

function tagIn(bytes: Uint8Array, at: number, h: Header): Mp3Scan["tag"] {
  const sideInfo = h.mpeg1 ? (h.channels === 1 ? 17 : 32) : h.channels === 1 ? 9 : 17;
  const text = (offset: number) => String.fromCharCode(...bytes.subarray(at + offset, at + offset + 4));
  const xing = text(4 + sideInfo);
  if (xing === "Xing" || xing === "Info") return xing;
  return text(36) === "VBRI" ? "VBRI" : null;
}

/** Walks the frames of a whole file, or of its start when `bytes` is only the first part. */
export function scanMp3(bytes: Uint8Array): Mp3Scan {
  let at = id3Size(bytes);
  // The first frame is where two headers follow one another, so a stray 0xFF in the tag's padding isn't taken for one.
  while (at < bytes.length) {
    const h = frameHeader(bytes, at);
    if (h && (at + h.length >= bytes.length || frameHeader(bytes, at + h.length))) break;
    at++;
  }
  const scan: Mp3Scan = {
    frames: 0,
    bitrates: new Map(),
    sampleRate: 0,
    channels: 2,
    tag: null,
    audioStart: at,
    audioBytes: 0,
    junk: 0,
    ms: 0,
    drift: { most: 0, least: 0 },
  };
  let samples = 0;
  let first = true;
  while (at < bytes.length) {
    const h = frameHeader(bytes, at);
    if (!h) {
      // ID3v1 and APE tags close a file; anything else between frames is junk.
      if (bytes[at] === 0x54 && bytes[at + 1] === 0x41 && bytes[at + 2] === 0x47) break;
      if (String.fromCharCode(...bytes.subarray(at, at + 8)) === "APETAGEX") break;
      scan.junk++;
      at++;
      continue;
    }
    if (at + h.length > bytes.length) break;
    if (first) {
      scan.sampleRate = h.sampleRate;
      scan.channels = h.channels;
      scan.tag = tagIn(bytes, at, h);
    }
    if (!(first && scan.tag)) {
      scan.frames++;
      scan.audioBytes += h.length;
      scan.bitrates.set(h.kbps, (scan.bitrates.get(h.kbps) ?? 0) + 1);
      samples += h.samples;
      if (h.sampleRate !== scan.sampleRate) scan.sampleRate = Math.min(scan.sampleRate, h.sampleRate);
      const drift = (samples / scan.sampleRate) * 1000 - (scan.audioBytes * 8) / h.kbps;
      if (drift > scan.drift.most) scan.drift.most = drift;
      if (drift < scan.drift.least) scan.drift.least = drift;
    }
    first = false;
    at += h.length;
  }
  scan.ms = scan.sampleRate ? Math.round((samples / scan.sampleRate) * 1000) : 0;
  return scan;
}

/** The one bitrate of a constant-bitrate file, or null. */
export function constantKbps(scan: Mp3Scan): number | null {
  if (scan.tag === "Xing" || scan.tag === "VBRI" || scan.bitrates.size !== 1) return null;
  return [...scan.bitrates.keys()][0]!;
}

/** The average bitrate of the frames read, in kbps. */
export const averageKbps = (scan: Mp3Scan) => (scan.audioBytes * 8) / scan.ms;

/** Why a file sounds too poor to serve, which no re-encode can mend: under the floor, as it is or, where its bitrate
 *  varies, on average. A re-encode at 64 kbps of a 48 kbps file has no more treble than it. */
export function floorProblems(scan: Mp3Scan): string[] {
  const problems: string[] = [];
  const kbps = constantKbps(scan);
  if (kbps !== null && kbps < MIN_KBPS) problems.push(`${kbps} kbps, under ${MIN_KBPS}`);
  if (kbps === null && averageKbps(scan) < MIN_KBPS) problems.push(`${Math.round(averageKbps(scan))} kbps on average, under ${MIN_KBPS}`);
  if (scan.sampleRate < MIN_SAMPLE_RATE) problems.push(`${scan.sampleRate} Hz, under ${MIN_SAMPLE_RATE}`);
  return problems;
}

/** Why the app can't use this file, or nothing. */
export function fileProblems(scan: Mp3Scan): string[] {
  if (!scan.frames) return ["no MP3 audio frames"];
  const problems: string[] = [];
  const kbps = constantKbps(scan);
  if (kbps === null) {
    const seen = [...scan.bitrates.keys()];
    problems.push(`variable bitrate (${scan.tag ? `${scan.tag} tag` : `${Math.min(...seen)} to ${Math.max(...seen)} kbps`})`);
  }
  problems.push(...floorProblems(scan));
  // A player seeking by arithmetic counts junk as audio and lands late by its playing time.
  if (kbps && (scan.junk * 8) / kbps > MAX_SEEK_ERROR_MS)
    problems.push(`${scan.junk} bytes of junk between frames (${Math.round((scan.junk * 8) / kbps)} ms)`);
  const late = kbps ? unpaddedMs(scan) : 0;
  if (Math.abs(late) > MAX_SEEK_ERROR_MS)
    problems.push(
      `frames ${late > 0 ? "without" : "with extra"} padding: a seek by arithmetic lands up to ${Math.abs(late)} ms ${late > 0 ? "late" : "early"}`,
    );
  return problems;
}

/** How much longer a constant-bitrate file plays than its frames' bytes at
 *  its bitrate say, in milliseconds, wherever in it that is most: at 44.1 or
 *  22.05 kHz a frame holds a fraction of a byte more than a whole number, and
 *  an encoder adds a padding byte to some frames to make up for it. One that
 *  never does plays 0.1 to 0.5% longer than its bytes say, so a player that
 *  finds a time by arithmetic lands late, 2.3 s at 1,000 s, and later the
 *  further into the file. Negative where it lands early at worst. A stretch
 *  without padding followed by one with too much ends even, though a seek in
 *  the middle lands late, so the end alone can't tell. */
const unpaddedMs = ({ drift }: Mp3Scan) => Math.round(drift.most >= -drift.least ? drift.most : drift.least);
