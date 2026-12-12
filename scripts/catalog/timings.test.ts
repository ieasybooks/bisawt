import { describe, expect, it } from "vitest";
import { passesOf, returns, surahTimings, type AyahTiming } from "./timings.ts";

const AL_FATIHAH = 1; // 7 ayat, the basmala the first
const AT_TAWBAH = 9; // no basmala
const AL_KAWTHAR = 108; // 3 ayat
const AL_IKHLAS = 112; // 4 ayat
/** Longer than any list here. */
const FILE_MS = 3_600_000;

/** Entries for these ayah numbers, each recited for 4 s with a 1 s pause after it, from `from`. */
const entries = (ayat: number[], from = 1000): AyahTiming[] => ayat.map((ayah, i) => [ayah, from + i * 5000, from + i * 5000 + 4000]);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("surahTimings", () => {
  it("takes ayah 0 for the basmala and starts each ayah 200 ms ahead of its voice", () => {
    // Al-Kawthar: the basmala at 1 s, ayat 1 to 3 at 6, 11 and 16 s.
    expect(surahTimings(entries([0, 1, 2, 3]), AL_KAWTHAR, FILE_MS)).toEqual({ basmala: 800, ayat: [5800, 10800, 15800] });
  });

  it("keeps Al-Fatihah's basmala as its ayah 1, and At-Tawbah without one", () => {
    expect(surahTimings(entries(range(1, 7)), AL_FATIHAH, FILE_MS)).toEqual({
      basmala: null,
      ayat: range(0, 6).map((i) => 800 + i * 5000),
    });
    expect(surahTimings(entries(range(1, 129)), AT_TAWBAH, FILE_MS)).toMatchObject({ basmala: null });
  });

  it("leaves the basmala out where the reciter doesn't say it", () => {
    expect(surahTimings(entries([1, 2, 3]), AL_KAWTHAR, FILE_MS)).toEqual({ basmala: null, ayat: [800, 5800, 10800] });
  });

  it("starts halfway into a pause shorter than twice the lead, and at the voice where there is none", () => {
    const list: AyahTiming[] = [
      [0, 3000, 6000],
      [1, 6300, 9000], // 300 ms after the basmala
      [2, 9000, 12000], // joined to ayah 1
      [3, 12000 + 100, 15000], // 100 ms after ayah 2: 50 ms back
    ];
    // Also from the start of the file: the basmala at 150 ms has only 150 ms of quiet before it.
    expect(surahTimings(list, AL_KAWTHAR, FILE_MS)).toEqual({ basmala: 2800, ayat: [6150, 9000, 12050] });
    expect(surahTimings([[0, 150, 3000], ...list.slice(1)], AL_KAWTHAR, FILE_MS)).toMatchObject({ basmala: 75 });
  });

  it("keeps each ayah's first recitation in ayat and each return in again, and an ayah said twice in a row as one", () => {
    // Husary's mujawwad goes back to 2:235 after 2:236; Shatri says 37:87 twice in a row.
    const list: AyahTiming[] = [
      [1, 1000, 5000],
      [2, 6000, 10000],
      [1, 11000, 15000],
      [2, 16000, 20000],
      [3, 21000, 25000],
      [3, 26000, 30000],
    ];
    expect(surahTimings(list, AL_KAWTHAR, FILE_MS)).toEqual({
      basmala: null,
      ayat: [800, 5800, 20800],
      again: [
        [1, 10800],
        [2, 15800],
      ],
    });
  });

  it("goes on with an ayah where a return timed inside it ends, and measures pauses from the furthest end", () => {
    // Abkar's 15:49, said again inside 15:50 as v4 times it: 15:50's two sayings are one entry around the return.
    const list: AyahTiming[] = [
      [1, 1000, 5000],
      [2, 6000, 20000],
      [1, 12000, 14000],
      [3, 20100, 25000],
    ];
    expect(surahTimings(list, AL_KAWTHAR, FILE_MS)).toEqual({
      basmala: null,
      ayat: [800, 5800, 20050],
      again: [
        [1, 12000],
        [2, 14000],
      ],
    });
  });

  it("goes on with that ayah only where the next entry starts 2 s or more after the return", () => {
    const after = (next: number): AyahTiming[] => [
      [1, 1000, 5000],
      [2, 6000, 20000],
      [1, 12000, 14000],
      [3, next, 25000],
    ];
    expect(surahTimings(after(16000), AL_KAWTHAR, FILE_MS)).toMatchObject({
      again: [
        [1, 12000],
        [2, 14000],
      ],
    });
    expect(surahTimings(after(15999), AL_KAWTHAR, FILE_MS)).toMatchObject({ again: [[1, 12000]] });
  });

  it("doesn't go on with the ayah a return is timed inside when the next entry follows the return at once", () => {
    const list: AyahTiming[] = [
      [1, 1000, 5000],
      [2, 6000, 20000],
      [1, 12000, 14000],
      [3, 15000, 25000],
    ];
    expect(surahTimings(list, AL_KAWTHAR, FILE_MS)).toEqual({ basmala: null, ayat: [800, 5800, 15000], again: [[1, 12000]] });
  });

  it("leaves again out where the reciter never recites an ayah again", () => {
    expect(surahTimings(entries([0, 1, 2, 3]), AL_KAWTHAR, FILE_MS)).not.toHaveProperty("again");
  });

  it("reports missing, unknown and misplaced ayat", () => {
    expect(surahTimings(entries([0, 1, 2]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["no timing for the last ayah"] });
    expect(surahTimings(entries([0, 2, 3]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["no timing for ayah 1"] });
    expect(surahTimings(entries([0, 1, 2, 3, 4]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["unexpected entries for ayah 4"] });
    // A basmala in a surah that has none as such.
    expect(surahTimings(entries([0, ...range(1, 7)]), AL_FATIHAH, FILE_MS)).toEqual({ problems: ["unexpected entries for ayah 0"] });
    expect(surahTimings(entries([0, 2, 1, 3]), AL_KAWTHAR, FILE_MS)).toEqual({
      problems: ["ayah 2 starts no later than the one before it"],
    });
    expect(surahTimings(entries([0, 1, 0, 2, 3]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["the basmala recited again"] });
  });

  it("reports going back twice in a row, where mp3quran's alignment is lost", () => {
    // Al-Ikhlas, 4 ayat: back from 4 to 3, then on back to 2.
    expect(surahTimings(entries([0, 1, 2, 3, 4, 3, 2, 3, 4]), AL_IKHLAS, FILE_MS)).toEqual({
      problems: ["goes back twice in a row, ayat 4, 3, 2 at 30.8 s"],
    });
    // Back to 2 and on from there, with 3 said twice in a row, is a return.
    expect(surahTimings(entries([0, 1, 2, 3, 4, 2, 3, 3, 4]), AL_IKHLAS, FILE_MS)).toHaveProperty("again");
  });

  it("reports timings that end more than a second after the file", () => {
    // Al-Kawthar's three ayat end at 15 s.
    expect(surahTimings(entries([1, 2, 3]), AL_KAWTHAR, 14_000)).toMatchObject({ ayat: [800, 5800, 10800] });
    expect(surahTimings(entries([1, 2, 3]), AL_KAWTHAR, 13_999)).toEqual({ problems: ["timings run past the end of the file"] });
  });
});

describe("passesOf", () => {
  it("gives each pass's start with where its voice begins, a return's end for the ayah it goes on with", () => {
    const list: AyahTiming[] = [
      [1, 1000, 5000],
      [2, 6000, 20000],
      [1, 12000, 14000],
      [3, 20100, 25000],
    ];
    expect(passesOf(list)).toEqual([
      { ayah: 1, at: 800, voice: 1000 },
      { ayah: 2, at: 5800, voice: 6000 },
      { ayah: 1, at: 12000, voice: 12000 },
      { ayah: 2, at: 14000, voice: 14000 },
      { ayah: 3, at: 20050, voice: 20100 },
    ]);
  });
});

describe("returns", () => {
  it("finds where the reciter goes back to an ayah before the furthest he reached", () => {
    // Qatami recites Az-Zalzalah 1 to 5, then starts again from ayah 1.
    expect(returns(entries([0, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 6]))).toEqual([1, 2, 3, 4]);
    expect(returns(entries([234, 235, 236, 235, 237]))).toEqual([235]);
  });

  it("doesn't count an ayah said twice in a row, which the light still follows", () => {
    expect(returns(entries([0, 1, 2, 2, 3]))).toEqual([]);
  });
});
