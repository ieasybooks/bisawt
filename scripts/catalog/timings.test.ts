import { describe, expect, it } from "vitest";
import type { TimingEntry } from "./mp3quran.ts";
import { normaliseTimings } from "./timings.ts";

const AL_FATIHAH = 1;
const AL_BAQARAH = 2;
const AT_TAWBAH = 9;
const AL_KAWTHAR = 108; // 3 ayat
/** Longer than any list here. */
const FILE_MS = 3_600_000;

/** Entries for these ayah numbers, each lasting a second from `from`. */
const entries = (ayat: number[], from = 0): TimingEntry[] =>
  ayat.map((ayah, i) => ({ ayah, start_time: from + i * 1000, end_time: from + (i + 1) * 1000 }));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("normaliseTimings", () => {
  it("drops ayah 0, so lists with and without it come out the same", () => {
    // Maher's Al-Baqarah lists ayat 1 to 286; Abdul Basit's puts an ayah 0 before them.
    const plain = entries(range(1, 286), 6780);
    const withZero = [{ ayah: 0, start_time: 0, end_time: 6780 }, ...plain];
    const normal = normaliseTimings(plain, AL_BAQARAH, FILE_MS);
    expect(normaliseTimings(withZero, AL_BAQARAH, FILE_MS)).toEqual(normal);
    expect(normal).toEqual({ starts: plain.map((e) => e.start_time), renumbered: false });
  });

  it("renumbers Al-Fatihah and At-Tawbah lists that count from 0", () => {
    // Husary's Al-Fatihah numbers its basmala, ayah 1, as 0; Minshawi's At-Tawbah numbers ayah 1 as 0.
    expect(normaliseTimings(entries(range(0, 6)), AL_FATIHAH, FILE_MS)).toMatchObject({
      starts: range(0, 6).map((i) => i * 1000),
      renumbered: true,
    });
    expect(normaliseTimings(entries(range(0, 128)), AT_TAWBAH, FILE_MS)).toMatchObject({ renumbered: true });
  });

  it("doesn't renumber elsewhere: a list from 0 that stops short is missing its last ayah", () => {
    // Hudhaifi's lists stop one ayah short in every surah, his Al-Fatihah two as numbered.
    expect(normaliseTimings(entries(range(0, 2)), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["no timing for the last ayah"] });
    expect(normaliseTimings(entries(range(0, 5)), AL_FATIHAH, FILE_MS)).toEqual({ problems: ["no timing for ayat 6, 7"] });
  });

  it("reports duplicate, unknown and reordered ayat", () => {
    expect(normaliseTimings(entries([1, 2, 2, 3]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["unexpected entries for ayah 2"] });
    expect(normaliseTimings(entries([1, 2, 3, 4]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["unexpected entries for ayah 4"] });
    expect(normaliseTimings(entries([1, 3, 2]), AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["ayat listed out of order"] });
  });

  it("reports an ayah that starts no later than the one before it", () => {
    // Ibrahim Al-Akhdar's Ad-Duha gives ayah 10 no length, so ayah 11 starts with it.
    const list = entries([1, 2, 3]);
    list[2]!.start_time = list[1]!.start_time;
    expect(normaliseTimings(list, AL_KAWTHAR, FILE_MS)).toEqual({ problems: ["ayah 3 starts no later than the one before it"] });
  });

  it("reports timings that end more than a second after the file", () => {
    // Al-Kawthar's three ayat, a second each, end at 3 s.
    expect(normaliseTimings(entries([1, 2, 3]), AL_KAWTHAR, 2000)).toMatchObject({ starts: [0, 1000, 2000] });
    expect(normaliseTimings(entries([1, 2, 3]), AL_KAWTHAR, 1999)).toEqual({ problems: ["timings run past the end of the file"] });
  });
});
