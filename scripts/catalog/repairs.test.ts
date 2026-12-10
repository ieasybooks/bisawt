import { describe, expect, it } from "vitest";
import { offsetToPause, verdict } from "./pauses.ts";
import { agreedStart, lostSurah, onAlignersReference, opinionStarts, sides, whoLost } from "./repairs.ts";
import { passesOf, type AyahTiming } from "./timings.ts";

describe("agreedStart", () => {
  it("takes the mean where every opinion, at least two, hears the ayah begin within 250 ms", () => {
    expect(agreedStart([[10_000], [10_200]])).toBe(10_100);
    expect(agreedStart([[10_000, 50_000], [10_100]])).toBe(10_050);
  });

  it("takes opinions 250 ms apart, and no further", () => {
    expect(agreedStart([[10_000], [10_250]])).toBe(10_125);
    expect(agreedStart([[10_000], [10_251]])).toBeNull();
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
  const inPauses = (at: number) => verdict(offsetToPause(at, pauses));
  const entries: AyahTiming[] = [
    [1, 0, 4000],
    [2, 5000, 9000],
    [3, 12_000, 14_000],
    [4, 15_000, 19_000],
  ];
  const opinions = (heard: Record<number, number[][]>) => ({
    verdict: inPauses,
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

describe("lostSurah", () => {
  /** Ayat recited one after another, each 4 s with a second's pause before it, the basmala first. */
  const recited = (ayat: number[]): AyahTiming[] => ayat.map((ayah, i) => [ayah, i * 5000 + 1000, i * 5000 + 5000]);
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  // Ar-Rahman's reciter goes back from 40 to 37 and recites on (Al-Khalaf's 55:26-28, longer). QUA follows him, and
  // hears every ayah begin 120 ms before v4 does; v4 misses the return and stretches 40 over it.
  const truth = recited([0, ...range(1, 40), ...range(37, 40), ...range(41, 78)]);
  const v4: AyahTiming[] = [...truth.slice(0, 40), [40, truth[40]![1], truth[44]![2]], ...truth.slice(45)];
  const qua = (entries: AyahTiming[]) => ({
    entries: entries.map(([ayah, start, end]): AyahTiming => [ayah, start - 120, end - 120]),
    words: entries.map(([, start, end]): [number, number][] => [[start - 120, end - 120]]),
  });
  const aligner = (entries = v4, words = entries.map(([, start, end]): [number, number][] => [[start, end]])) => ({
    name: "mp3quran",
    raw: entries,
    words,
    entries,
    duration: truth.at(-1)![2] + 3000,
  });
  const follower = (entries = truth) => ({ name: "QUA v5.1.0", source: "QUA v5.1.0 (test)", timeline: qua(entries), offset: -120 });
  // voltarostudio hears 38 begin where the reciter goes back to it.
  const voltaro = { names: ["voltarostudio"], heard: (ayah: number) => [ayah === 38 ? [truth[42]![1]] : []] };
  const all = () => true;

  it("takes QUA's timeline, on v4's reference, where another opinion says v4 lost its place and QUA's holds up", () => {
    const found = lostSurah(55, aligner(), follower(), voltaro, all);
    expect(found).toEqual({
      taken: truth,
      note: "55 Ar-Rahman: the light differs from QUA v5.1.0's for 15.0 s from 3:25.9, ayah 40 against 37; voltarostudio sides with QUA v5.1.0 at ayat 38; taken from QUA v5.1.0 (test), 83 entries, each 120 ms later on mp3quran's reference, 82 of its 82 starts confirmed",
    });
  });

  it("takes it only where 98% of its starts are confirmed", () => {
    // 82 passes: 81 confirmed is 98.8%, 80 is 97.6%. Here ayat 1 to n aren't.
    const unconfirmed = (n: number) => (p: { ayah: number }) => p.ayah > n;
    expect(lostSurah(55, aligner(), follower(), voltaro, unconfirmed(1))).toHaveProperty("taken");
    expect(lostSurah(55, aligner(), follower(), voltaro, unconfirmed(2))).toEqual({
      lost: [
        "55 Ar-Rahman: the light differs from QUA v5.1.0's for 15.0 s from 3:25.9, ayah 40 against 37; voltarostudio sides with QUA v5.1.0 at ayat 38; its timeline is confirmed on only 80 of its 82 starts (97.6%), under 98.0%: not 1 at 0:05.8, 2 at 0:10.8",
      ],
    });
  });

  it("finds nothing lost where the light differs for 10 s at most", () => {
    // Back from 40 to 38 only: QUA lights 38 and 39 again for 10 s, where v4 lights 40.
    const shorter = recited([0, ...range(1, 40), ...range(38, 40), ...range(41, 78)]);
    const missed: AyahTiming[] = [...shorter.slice(0, 40), [40, shorter[40]![1], shorter[43]![2]], ...shorter.slice(44)];
    expect(lostSurah(55, aligner(missed), follower(shorter), voltaro, all)).toBeNull();
    const later = shorter.map(([ayah, start, end], i): AyahTiming => (i === 43 ? [ayah, start + 10, end] : [ayah, start, end]));
    expect(lostSurah(55, aligner(missed), follower(later), voltaro, all)).toHaveProperty("lost");
  });

  it("leaves it a problem where nothing tells which aligner lost its place", () => {
    const silent = { names: ["voltarostudio"], heard: () => [[]] };
    expect(lostSurah(55, aligner(), follower(), silent, all)).toEqual({
      lost: [
        "55 Ar-Rahman: the light differs from QUA v5.1.0's for 15.0 s from 3:25.9, ayah 40 against 37; nothing tells which aligner lost its place: mp3quran's words don't, and voltarostudio hears no ayah there begin where one has it and the other doesn't",
      ],
    });
  });

  it("leaves it a problem where v4's words say it lost its place but no opinion times every pass", () => {
    // Ayah 40's entry holds its words at its start and nothing for 61 s after.
    const long: AyahTiming[] = [...v4.slice(0, 40), [40, v4[40]![1], v4[40]![1] + 65_000]];
    const words = long.map(([, start, end], i): [number, number][] => (i === 40 ? [[start, start + 4000]] : [[start, end]]));
    const none = { name: "an opinion that times every pass", source: "", offset: null };
    expect(lostSurah(55, aligner(long, words), none, { names: [], heard: () => [] }, all)).toEqual({
      lost: [
        "55 Ar-Rahman: mp3quran lost its place: ayah 40's entry runs 65.0 s from 3:21.0, with none of its words for 61.0 s; no other opinion times every pass of it",
      ],
    });
  });
});
