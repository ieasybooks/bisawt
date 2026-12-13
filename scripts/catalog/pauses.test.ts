import { describe, expect, it } from "vitest";
import { betterShift, findPauses, inaudible, offsetToPause, pauseDepth, verdict, type Pause } from "./pauses.ts";

/** Levels every 10 ms: each span is [milliseconds, dB]. */
const levels = (...spans: [number, number][]) => Float32Array.from(spans.flatMap(([ms, db]) => Array<number>(ms / 10).fill(db)));

const SPEECH = -12;
/** A pause in a reciter with an echo, as Alafasy's are, not far below his voice: 18 dB here. */
const ECHO = -30;

describe("findPauses", () => {
  it("finds the quiet spells long enough to be pauses", () => {
    const found = findPauses(levels([2000, SPEECH], [600, -50], [1000, SPEECH], [100, -50], [1000, SPEECH]), 20);
    // The 100 ms dip is a stop consonant, not a pause.
    expect(found).toEqual([[2000, 2600]]);
  });

  it("takes 200 ms of quiet for a pause, and no less", () => {
    expect(findPauses(levels([1000, SPEECH], [200, -50], [1000, SPEECH]), 20)).toEqual([[1000, 1200]]);
    expect(findPauses(levels([1000, SPEECH], [190, -50], [1000, SPEECH]), 20)).toEqual([]);
  });

  it("measures quiet against the voice within a second, or the recording's speech less 10 dB where none is that near", () => {
    // -40 dB is 28 dB below the voice within a second of it, but only 18 dB below the speech less 10 dB further in.
    expect(findPauses(levels([2000, SPEECH], [3000, -40], [2000, SPEECH]), 20)).toEqual([
      [2000, 3000],
      [4000, 5000],
    ]);
    // The middle of a 5 s spell is held to 20 dB below the speech less 10 dB: -42 dB isn't below it, -42.5 dB is.
    expect(findPauses(levels([2000, SPEECH], [5000, -42], [2000, SPEECH]), 20)).toEqual([
      [2000, 3000],
      [6000, 7000],
    ]);
    expect(findPauses(levels([2000, SPEECH], [5000, -42.5], [2000, SPEECH]), 20)).toEqual([[2000, 7000]]);
  });

  it("finds a short surah's pauses with the depth its reciter's long ones show", () => {
    const sura = (minutes: number) =>
      levels(
        ...Array.from({ length: minutes * 12 }, (): [number, number][] => [
          [4000, SPEECH],
          [1000, ECHO],
        ]).flat(),
      );
    // A short surah opens on digital silence, which alone would set the bar far below its echoing pauses.
    const short = levels([500, -100], [4000, SPEECH], [500, ECHO], [4000, SPEECH], [500, ECHO], [4000, SPEECH]);
    expect(findPauses(short, pauseDepth([short]))).toEqual([[0, 500]]);
    // Three minutes is long enough to set it; 10 ms less isn't.
    const threeMinutes = sura(4).slice(0, 18_000);
    expect(pauseDepth([short, short, threeMinutes])).toBe(pauseDepth([threeMinutes]));
    expect(pauseDepth([short, short, threeMinutes.slice(0, -1)])).toBe(pauseDepth([short]));
    expect(findPauses(short, pauseDepth([sura(4), sura(6), short]))).toEqual([
      [0, 500],
      [4500, 5000],
      [9000, 9500],
    ]);
  });
});

describe("offsetToPause and verdict", () => {
  const pauses: Pause[] = [
    [1000, 2000],
    [5000, 5500],
  ];

  it("measures how far a start is from the nearest pause, and on which side", () => {
    expect(offsetToPause(1500, pauses)).toBe(0);
    expect(offsetToPause(2100, pauses)).toBe(-100);
    expect(offsetToPause(4900, pauses)).toBe(100);
    expect(offsetToPause(3400, pauses)).toBe(-1400);
    expect(offsetToPause(9000, pauses)).toBe(-3500);
    expect(offsetToPause(0, [])).toBe(Infinity);
  });

  it("allows starts near a pause, and joined ayat far from any", () => {
    expect([0, 250, -250].map(verdict)).toEqual(["pause", "pause", "pause"]);
    expect([251, -2500].map(verdict)).toEqual(["off", "off"]);
    expect([2501, Infinity].map(verdict)).toEqual(["joined", "joined"]);
  });
});

describe("betterShift", () => {
  /** No first pass before the starts, and no end of the file after them. */
  const ANYWHERE: [number, number] = [Infinity, Infinity];

  const pauses: Pause[] = Array.from({ length: 10 }, (_, k) => [3000 * (k + 1), 3000 * (k + 1) + 600]);

  it("finds timings measured on a recording that started a second later", () => {
    const starts = pauses.map(([start]) => start + 1300);
    expect(betterShift(starts, pauses, ANYWHERE)).toEqual({ shift: -1000, before: 0, after: 1 });
  });

  it("tries no shift that puts the surah's first pass, the basmala too, before the file, or a start past its end", () => {
    // A second late, as above, but with the basmala 400 ms into the file: a second earlier would put it before the file.
    // (Two seconds later fits too, the pauses coming every three seconds, but the file ends a second after the last start.)
    const late = pauses.map(([start]) => start + 1300);
    expect(betterShift(late, pauses, [400, late.at(-1)! + 1000])).toBeNull();
    // A second early, with the file ending 800 ms after the last start, and the basmala 700 ms into it.
    const early = pauses.map(([start]) => start - 1300);
    expect(betterShift(early, pauses, ANYWHERE)).toMatchObject({ shift: 1600 });
    expect(betterShift(early, pauses, [700, early.at(-1)! + 800])).toBeNull();
  });

  it("finds a shift only where it puts at least a quarter more starts in a pause, and no more than 3 s", () => {
    const one: Pause[] = [[10_000, 10_200]];
    expect(betterShift([9000, 20_000, 30_000, 40_000], one, ANYWHERE)).toEqual({ shift: 1100, before: 0, after: 0.25 });
    expect(betterShift([9000, 20_000, 30_000, 40_000, 50_000], one, ANYWHERE)).toBeNull();
    expect(betterShift([6750], one, ANYWHERE)).toMatchObject({ shift: 3000 });
    expect(betterShift([6700], one, ANYWHERE)).toBeNull();
  });

  it("stays quiet when the timings already fit", () => {
    expect(
      betterShift(
        pauses.map(([start]) => start + 300),
        pauses,
        ANYWHERE,
      ),
    ).toBeNull();
  });
});

describe("inaudible", () => {
  it("turns away a silent file, whose starts would all pass as joined", () => {
    // 25 s of digital silence, as envelope.ts measures it.
    expect(inaudible(levels([25_000, -100]))).toBe("no recitation to hear: its speech is at -100 dB, under -45 dB");
    expect(inaudible(new Float32Array())).toMatch(/^no recitation to hear/);
  });

  it("hears the quietest reciter in the catalog, and a recitation that is mostly pauses", () => {
    expect(inaudible(levels([60_000, -32.5]))).toBeNull();
    // Speech for 10% of the file is enough for its 95th percentile.
    expect(inaudible(levels([9000, -100], [1000, SPEECH]))).toBeNull();
    expect(inaudible(levels([9600, -100], [400, SPEECH]))).toMatch(/^no recitation to hear/);
  });
});
