import { describe, expect, it } from "vitest";
import { betterShift, findBasmala, findPauses, offsetToPause, pauseDepth, split, usualBasmala, verdict, type Pause } from "./pauses.ts";

/** Levels every 10 ms: each span is [milliseconds, dB]. */
const levels = (...spans: [number, number][]) => Float32Array.from(spans.flatMap(([ms, db]) => Array<number>(ms / 10).fill(db)));

const SPEECH = -12;
/** A pause in a reciter with an echo, as Alafasy's are: only some 18 dB below his voice. */
const ECHO = -30;

describe("findPauses", () => {
  it("finds the quiet spells long enough to be pauses", () => {
    const found = findPauses(levels([2000, SPEECH], [600, -50], [1000, SPEECH], [100, -50], [1000, SPEECH]), 20);
    // The 100 ms dip is a stop consonant, not a pause.
    expect(found).toEqual([[2000, 2600]]);
  });

  it("splits a recording between its voice and its quiet", () => {
    const threshold = split(levels([3000, -60], [7000, SPEECH]));
    expect(threshold).toBeGreaterThanOrEqual(-60);
    expect(threshold).toBeLessThan(SPEECH);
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

describe("usualBasmala", () => {
  it("takes the length every surah has, past isti'adhas and breaths that split the basmala", () => {
    const surahs: { firstAyah: number; pauses: Pause[] }[] = [
      // basmala only
      {
        firstAyah: 5800,
        pauses: [
          [0, 300],
          [5300, 6500],
        ],
      },
      // isti'adha, then basmala
      {
        firstAyah: 10300,
        pauses: [
          [0, 500],
          [4000, 4800],
          [9800, 11000],
        ],
      },
      // basmala with a breath after «بسم الله», twice
      {
        firstAyah: 5800,
        pauses: [
          [0, 300],
          [2500, 2800],
          [5300, 6500],
        ],
      },
      {
        firstAyah: 5700,
        pauses: [
          [0, 300],
          [2400, 2700],
          [5200, 6400],
        ],
      },
    ];
    expect(usualBasmala(surahs)).toBe(5000);
    expect(findBasmala(5800, surahs[2]!.pauses, 5000)).toEqual({ at: 100, lasts: 5000 });
  });
});

describe("findBasmala", () => {
  const BASMALA = 5000;

  it("finds the basmala after an isti'adha, a little ahead of its voice", () => {
    // Isti'adha from 0.5 s, basmala from 4.8 s, ayah 1 starting inside the pause after it.
    const pauses: Pause[] = [
      [0, 500],
      [4000, 4800],
      [9800, 11000],
    ];
    expect(findBasmala(10300, pauses, BASMALA)).toEqual({ at: 4600, lasts: 5000 });
  });

  it("takes the voice that lasts closest to the reciter's usual basmala", () => {
    // A long isti'adha, then a basmala a little shorter than usual.
    const pauses: Pause[] = [
      [3500, 4300],
      [8300, 9000],
    ];
    expect(findBasmala(8600, pauses, BASMALA)).toMatchObject({ at: 4100, lasts: 4000 });
  });

  it("finds a basmala joined to ayah 1, with no pause between them", () => {
    expect(findBasmala(6000, [[0, 300]], BASMALA)).toEqual({ at: 100, lasts: 5700 });
  });

  it("finds none when nothing is recited before ayah 1", () => {
    expect(findBasmala(700, [[0, 900]], BASMALA)).toBeNull();
  });
});

describe("betterShift", () => {
  const pauses: Pause[] = Array.from({ length: 10 }, (_, k) => [3000 * (k + 1), 3000 * (k + 1) + 600]);

  it("finds timings measured on a recording that started a second later", () => {
    const starts = pauses.map(([start]) => start + 1300);
    expect(betterShift(starts, pauses)).toEqual({ shift: -1000, before: 0, after: 1 });
  });

  it("stays quiet when the timings already fit", () => {
    expect(
      betterShift(
        pauses.map(([start]) => start + 300),
        pauses,
      ),
    ).toBeNull();
  });
});
