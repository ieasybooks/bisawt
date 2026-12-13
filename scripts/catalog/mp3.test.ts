import { describe, expect, it } from "vitest";
import { constantKbps, fileProblems, floorProblems, scanMp3 } from "./mp3.ts";

// Second header byte: MPEG-1 or MPEG-2.5, Layer III, no CRC. Third: bitrate and sample-rate indexes.
const MPEG1 = 0xfb;
const MPEG2 = 0xf3;
const MPEG25 = 0xe3;
/** Each bitrate's index in the header, and its frame's length in bytes as the
 *  MPEG spec gives it: at 44.1 kHz for MPEG-1, at 22.05 kHz (or 16 kHz, `slow`)
 *  for MPEG-2, at 11.025 kHz for MPEG-2.5. */
const FRAMES: Record<number, Record<number, [index: number, length: number]>> = {
  [MPEG1]: { 48: [3, 156], 56: [4, 182], 64: [5, 208], 128: [9, 417], 160: [10, 522] },
  [MPEG2]: { 64: [8, 208] },
  [MPEG25]: { 32: [4, 208] },
};

function frame(kbps: number, { version = MPEG1, tag = "", padded = false, slow = false } = {}): Uint8Array {
  const [index, length] = FRAMES[version]![kbps]!;
  const bytes = new Uint8Array((slow ? 288 : length) + (padded ? 1 : 0));
  bytes.set([0xff, version, (index << 4) | (slow ? 8 : 0) | (padded ? 2 : 0), 0]);
  // A stereo MPEG-1 frame's side information takes 32 bytes after the header.
  if (tag) bytes.set(new TextEncoder().encode(tag), 36);
  return bytes;
}

const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};
const repeat = (n: number, make: (i: number) => Uint8Array) => join(...Array.from({ length: n }, (_, i) => make(i)));
/** A 128 kbps frame at 44.1 kHz holds 417.96 bytes: an encoder pads the frames that make up the fraction, as LAME does. */
const padded128 = (i: number) =>
  frame(128, { padded: Math.floor(((i + 1) * 1152 * 16000) / 44100) - Math.floor((i * 1152 * 16000) / 44100) > 417 });

/** An ID3v2 tag whose contents hold a stray frame sync, as pictures can. */
function id3(size: number): Uint8Array {
  const tag = new Uint8Array(10 + size);
  tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, (size >> 7) & 0x7f, size & 0x7f]);
  tag.set([0xff, MPEG1, 0x90, 0], 20);
  return tag;
}

describe("scanMp3", () => {
  it("passes a constant-bitrate file, past its ID3 tags", () => {
    const file = join(
      id3(300),
      repeat(100, () => frame(128)),
      new TextEncoder().encode("TAG".padEnd(128)),
    );
    const scan = scanMp3(file);
    expect(scan).toMatchObject({ frames: 100, sampleRate: 44100, audioStart: 310, junk: 0, ms: Math.round((100 * 1152 * 1000) / 44100) });
    expect(constantKbps(scan)).toBe(128);
    expect(fileProblems(scan)).toEqual([]);
  });

  it("turns away a variable bitrate, with or without its Xing tag", () => {
    const varying = scanMp3(repeat(50, (i) => frame(i % 2 ? 160 : 128)));
    expect(fileProblems(varying)).toEqual(["variable bitrate (128 to 160 kbps)"]);
    // LAME tags VBR files "Xing" even when the first frames share a bitrate.
    const tagged = scanMp3(
      join(
        frame(128, { tag: "Xing" }),
        repeat(50, () => frame(128)),
      ),
    );
    expect(tagged.frames).toBe(50);
    expect(fileProblems(tagged)).toEqual(["variable bitrate (Xing tag)"]);
  });

  it("takes LAME's Info tag for what it is, a constant bitrate", () => {
    const scan = scanMp3(
      join(
        frame(128, { tag: "Info" }),
        repeat(50, () => frame(128)),
      ),
    );
    expect(scan).toMatchObject({ tag: "Info", frames: 50 });
    expect(fileProblems(scan)).toEqual([]);
  });

  it("turns away a low bitrate and a low sample rate", () => {
    // Abdul Basit's murattal on mp3quran: 32 kbps at 11.025 kHz.
    expect(fileProblems(scanMp3(repeat(50, () => frame(32, { version: MPEG25 }))))).toEqual(["32 kbps, under 64", "11025 Hz, under 22050"]);
  });

  it("holds a file to 64 kbps and 22.05 kHz, and no lower", () => {
    expect(fileProblems(scanMp3(repeat(50, () => frame(64))))).toEqual([]);
    expect(fileProblems(scanMp3(repeat(50, () => frame(56))))).toEqual(["56 kbps, under 64"]);
    expect(fileProblems(scanMp3(repeat(50, () => frame(64, { version: MPEG2 }))))).toEqual([]);
    expect(fileProblems(scanMp3(repeat(50, () => frame(64, { version: MPEG2, slow: true }))))).toEqual(["16000 Hz, under 22050"]);
  });

  it("holds a variable bitrate to the floor on average, which a re-encode can't raise", () => {
    expect(fileProblems(scanMp3(repeat(50, (i) => frame(i % 2 ? 56 : 48))))).toEqual([
      "variable bitrate (48 to 56 kbps)",
      "52 kbps on average, under 64",
    ]);
    expect(floorProblems(scanMp3(repeat(50, (i) => frame(i % 2 ? 64 : 128))))).toEqual([]);
  });

  it("lets junk between frames throw a seek off by 100 ms, and no more", () => {
    const withJunk = (bytes: number) =>
      join(
        repeat(20, () => frame(128)),
        new Uint8Array(bytes),
        repeat(20, () => frame(128)),
      );
    // At 128 kbps, 16 bytes are a millisecond.
    expect(fileProblems(scanMp3(withJunk(1600)))).toEqual([]);
    expect(fileProblems(scanMp3(withJunk(1601)))).toEqual(["1601 bytes of junk between frames (100 ms)"]);
  });

  it("counts junk between frames, which throws off seeking", () => {
    const scan = scanMp3(
      join(
        repeat(20, () => frame(128)),
        new Uint8Array(2000),
        repeat(20, () => frame(128)),
      ),
    );
    expect(scan).toMatchObject({ frames: 40, junk: 2000 });
    expect(fileProblems(scan)).toEqual(["2000 bytes of junk between frames (125 ms)"]);
  });

  it("turns away a constant bitrate whose frames aren't padded, which seeking by arithmetic lands late in", () => {
    // 2,000 frames, 52 s: unpadded they play 120 ms longer than their bytes say.
    expect(fileProblems(scanMp3(repeat(2000, () => frame(128))))).toEqual([
      "frames without padding: a seek by arithmetic lands up to 120 ms late",
    ]);
    expect(fileProblems(scanMp3(repeat(2000, padded128)))).toEqual([]);
    // 1,676 unpadded frames play 100.48 ms longer than their bytes say, 1,677 100.54 ms.
    expect(fileProblems(scanMp3(repeat(1676, () => frame(128))))).toEqual([]);
    expect(fileProblems(scanMp3(repeat(1677, () => frame(128))))).toEqual([
      "frames without padding: a seek by arithmetic lands up to 101 ms late",
    ]);
  });

  it("turns away a file whose frames drift by more than 100 ms anywhere, though they end even", () => {
    // At 64 kbps a frame holds 208.98 bytes: 4,000 unpadded frames play 490 ms past their bytes, and 192,000 frames each
    // padded play 490 ms short of theirs: the file ends even, and a seek 104 s in lands 490 ms late.
    const many = (n: number, one: Uint8Array) => {
      const out = new Uint8Array(n * one.length);
      for (let i = 0; i < n; i++) out.set(one, i * one.length);
      return out;
    };
    const scan = scanMp3(join(many(4000, frame(64)), many(192_000, frame(64, { padded: true }))));
    expect(Math.abs(scan.ms - (scan.audioBytes * 8) / 64)).toBeLessThan(1);
    expect(fileProblems(scan)).toEqual(["frames without padding: a seek by arithmetic lands up to 490 ms late"]);
  });
});
