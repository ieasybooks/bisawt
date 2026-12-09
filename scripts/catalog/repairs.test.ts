import { describe, expect, it } from "vitest";
import type { AyahTiming } from "./mp3quran.ts";
import { agreedStart, onAlignersReference, opinionStarts } from "./repairs.ts";
import { passesOf } from "./timings.ts";

describe("agreedStart", () => {
  it("takes the mean where every opinion, at least two, hears the ayah begin within 250 ms", () => {
    expect(agreedStart([[10_000], [10_200]])).toBe(10_100);
    expect(agreedStart([[10_000, 50_000], [10_100]])).toBe(10_050);
  });

  it("takes nothing from one opinion, opinions apart, or one that doesn't time the ayah", () => {
    expect(agreedStart([[10_000]])).toBeNull();
    expect(agreedStart([[10_000], [10_400]])).toBeNull();
    expect(agreedStart([[10_000], []])).toBeNull();
  });
});

describe("opinionStarts", () => {
  // Pauses at 4-5 s, 9-10.8 s and 14-15 s; ayah 3's voice at 10.8 s, but the aligner put it at 12 s, inside the voice.
  const pauses: [number, number][] = [
    [4000, 5000],
    [9000, 10_800],
    [14_000, 15_000],
  ];
  const verdict = (at: number) => {
    const distance = Math.min(...pauses.map(([from, to]) => (at < from ? from - at : at > to ? at - to : 0)));
    return distance <= 250 ? "pause" : distance > 2500 ? "joined" : "off";
  };
  const entries: AyahTiming[] = [
    [1, 0, 4000],
    [2, 5000, 9000],
    [3, 12_000, 14_000],
    [4, 15_000, 19_000],
  ];
  const opinions = (heard: Record<number, number[][]>) => ({
    verdict,
    agrees: (ayah: number, voice: number) =>
      heard[ayah] ? heard[ayah].some((ats) => ats.some((at) => Math.abs(at - voice) <= 250)) : null,
    heard: (ayah: number) => heard[ayah] ?? [],
  });

  it("takes the start both opinions hear, in a pause, where the aligner's is off one", () => {
    const { entries: mended, taken } = opinionStarts(entries, opinions({ 3: [[10_750], [10_850]] }));
    expect(mended[2]).toEqual([3, 10_800, 14_000]);
    expect(taken).toEqual([{ ayah: 3, from: 12_000, to: 10_800 }]);
  });

  it("leaves a start the opinions don't agree on, or one that agrees with the aligner", () => {
    expect(opinionStarts(entries, opinions({ 3: [[10_750], [11_500]] })).taken).toEqual([]);
    expect(opinionStarts(entries, opinions({ 3: [[12_000], [10_800]] })).taken).toEqual([]);
    expect(opinionStarts(entries, opinions({ 3: [[10_800]] })).taken).toEqual([]);
  });

  it("leaves a start where what the opinions hear isn't in a pause either", () => {
    expect(opinionStarts(entries, opinions({ 3: [[11_600], [11_650]] })).taken).toEqual([]);
  });
});

describe("onAlignersReference", () => {
  it("puts a surah taken from QUA on v4's reference, so its starts sit ahead of the voice as the reciter's others do", () => {
    // QUA hears every ayah begin 120 ms before v4 does, which v4's way would put at 4,000 and 9,000 ms.
    const qua: AyahTiming[] = [
      [0, 380, 3000],
      [1, 3880, 8000],
      [2, 8880, 12_000],
    ];
    expect(passesOf(onAlignersReference(qua, -120)).map(({ ayah, at }) => [ayah, at])).toEqual([
      [0, 300],
      [1, 3800],
      [2, 8800],
    ]);
  });
});
