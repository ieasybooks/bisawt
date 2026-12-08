import { describe, expect, it } from "vitest";
import { constantKbps, fileProblems, frameHeader, scanMp3 } from "./mp3.ts";

// Second header byte: MPEG-1 or MPEG-2.5, Layer III, no CRC. Third: bitrate and sample-rate indexes.
const MPEG1 = 0xfb;
const MPEG25 = 0xe3;
const KBPS_INDEX: Record<number, number> = { 32: 4, 64: 5, 128: 9, 160: 10 };

function frame(kbps: number, { version = MPEG1, tag = "" } = {}): Uint8Array {
  const header = new Uint8Array([0xff, version, (version === MPEG1 ? KBPS_INDEX[kbps]! : 4) << 4, 0]);
  const bytes = new Uint8Array(frameHeader(header, 0)!.length);
  bytes.set(header);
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

/** An ID3v2 tag whose contents hold a stray frame sync, as pictures can. */
function id3(size: number): Uint8Array {
  const tag = new Uint8Array(10 + size);
  tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, (size >> 7) & 0x7f, size & 0x7f]);
  tag.set([0xff, MPEG1, 0x90, 0], 20);
  return tag;
}

describe("frameHeader", () => {
  it("knows how long frames are", () => {
    expect(frameHeader(frame(128), 0)).toMatchObject({ kbps: 128, sampleRate: 44100, length: 417 });
    expect(frameHeader(frame(32, { version: MPEG25 }), 0)).toMatchObject({ kbps: 32, sampleRate: 11025, length: 208 });
  });
});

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
    expect(fileProblems(scanMp3(repeat(50, () => frame(64))))).toEqual([]);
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
});
