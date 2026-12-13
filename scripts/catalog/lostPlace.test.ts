import { describe, expect, it } from "vitest";
import { LOST_MS, lostPlaces, wordless } from "./lostPlace.ts";

describe("wordless", () => {
  it("finds the longest stretch of an entry with none of its words, at either end too", () => {
    expect(
      wordless(
        [5, 10_000, 40_000],
        [
          [10_100, 12_000],
          [11_500, 14_000],
          [30_000, 31_000],
        ],
      ),
    ).toBe(16_000);
    expect(wordless([5, 10_000, 40_000], [[10_000, 12_000]])).toBe(28_000);
    expect(wordless([5, 10_000, 40_000], [])).toBe(30_000);
  });

  it("counts only the words heard within the entry, wherever else they are", () => {
    // The ayah's words heard again later, where the reciter goes back to it.
    expect(
      wordless(
        [5, 0, 10_000],
        [
          [100, 9_900],
          [500_000, 501_000],
        ],
      ),
    ).toBe(100);
  });
});

describe("lostPlaces", () => {
  it("finds an entry that runs on with none of its words, as Al-Jalil's An-Naml 64 in v4", () => {
    // Ayah 64 heard at the start of its entry, and again at the end, where the second pass begins.
    const entries: [number, number, number][] = [
      [63, 859_830, 880_794],
      [64, 906_174, 1_274_806],
    ];
    const words: [number, number][][] = [
      [[859_900, 880_700]],
      [
        [906_174, 912_454],
        [1_149_217, 1_157_277],
        [1_250_000, 1_274_000],
      ],
    ];
    expect(lostPlaces(entries, words)).toEqual([{ index: 1, entry: entries[1], wordless: 1_149_217 - 912_454 }]);
  });

  it("finds an entry lost where it holds none of its words for over 60 s, and not at 60 s", () => {
    expect(lostPlaces([[5, 0, 61_000]], [[[0, 1000]]])).toEqual([]);
    expect(lostPlaces([[5, 0, 61_001]], [[[0, 1000]]])).toEqual([{ index: 0, entry: [5, 0, 61_001], wordless: 60_001 }]);
  });

  it("passes a long ayah heard all through, and an entry the aligner times no words for", () => {
    const long: [number, number, number] = [235, 0, 3 * LOST_MS];
    const throughout = Array.from({ length: 30 }, (_, i): [number, number] => [i * 6000, i * 6000 + 5000]);
    expect(lostPlaces([long], [throughout])).toEqual([]);
    expect(lostPlaces([long], [null])).toEqual([]);
  });
});
