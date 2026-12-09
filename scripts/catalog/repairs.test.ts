import { describe, expect, it } from "vitest";
import type { AyahTiming } from "./mp3quran.ts";
import { agreedStart, onAlignersReference, opinionStarts, sides, whoLost } from "./repairs.ts";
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

describe("sides and whoLost", () => {
  // Ar-Rahman's reciter goes back from 28 to 26 at 30 s and recites on. v4 misses the return and times 29 and 30
  // there; QUA times 26 to 28 again, then 29 and 30 where he says them.
  const v4: AyahTiming[] = [
    [26, 0, 9000],
    [27, 10_000, 19_000],
    [28, 20_000, 29_000],
    [29, 30_000, 39_000],
    [30, 40_000, 49_000],
    [31, 60_000, 69_000],
  ];
  const qua: AyahTiming[] = [
    [26, 0, 9000],
    [27, 10_000, 19_000],
    [28, 20_000, 29_000],
    [26, 30_000, 39_000],
    [27, 40_000, 49_000],
    [28, 50_000, 54_000],
    [29, 55_000, 57_000],
    [30, 57_500, 59_500],
    [31, 60_000, 69_000],
  ];
  const stretch: [number, number][] = [[30_000, 55_000]];
  const opinions =
    (...each: Record<number, number>[]) =>
    (ayah: number) =>
      each.map((heard) => (ayah in heard ? [heard[ayah]!] : []));

  it("hears another aligner side with QUA where it hears an ayah begin at one of QUA's passes and none of v4's", () => {
    expect(sides(v4, qua, opinions({ 26: 0, 29: 55_100, 30: 57_400 }), stretch)).toEqual({ follower: [29, 30], aligner: [] });
  });

  it("hears it side with v4 the other way round, and with neither where both time a pass there", () => {
    expect(sides(v4, qua, opinions({ 29: 30_100 }), stretch)).toEqual({ follower: [], aligner: [29] });
    // An opinion that times each ayah once can't follow the return: at 26's first pass it agrees with both.
    expect(sides(v4, qua, opinions({ 26: 50, 27: 10_000, 28: 20_100 }), stretch)).toEqual({ follower: [], aligner: [] });
    expect(sides(v4, qua, opinions({ 29: 55_100 }), [[0, 25_000]])).toEqual({ follower: [], aligner: [] });
  });

  it("finds v4 lost by its own words or by another opinion, QUA lost by another, and no one where it is split or silent", () => {
    expect(whoLost(true, { follower: [], aligner: [] })).toBe("aligner");
    expect(whoLost(false, { follower: [29], aligner: [] })).toBe("aligner");
    expect(whoLost(false, { follower: [], aligner: [29] })).toBe("follower");
    expect(whoLost(true, { follower: [], aligner: [29] })).toBe("split");
    expect(whoLost(false, { follower: [30], aligner: [29] })).toBe("split");
    expect(whoLost(false, { follower: [], aligner: [] })).toBe("unknown");
  });
});
