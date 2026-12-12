import { describe, expect, it } from "vitest";
import { pauseCheckProblems, startsIn, type Start } from "./pauseCheck.ts";
import type { Verdict } from "./pauses.ts";

/** `n` starts with this verdict, and an opinion agreeing (true), disagreeing (false) or timing none of them (null). */
const starts = (n: number, verdict: Verdict, agreed: boolean | null = null, surah = 1): Start[] =>
  Array.from({ length: n }, () => ({ surah, ayah: 1, again: false, at: 0, offset: 0, verdict, agreed, control: false }));

describe("pauseCheckProblems, where no opinion times most of the recording", () => {
  it("passes 90% of starts in a pause and 3% off, and no fewer or more", () => {
    expect(pauseCheckProblems([...starts(900, "pause"), ...starts(30, "off"), ...starts(70, "joined")], [])).toEqual([]);
    expect(pauseCheckProblems([...starts(899, "pause"), ...starts(30, "off"), ...starts(71, "joined")], [])).toEqual([
      "pause check: 89.9% of starts in a pause, under 90.0%",
    ]);
    expect(pauseCheckProblems([...starts(900, "pause"), ...starts(31, "off"), ...starts(69, "joined")], [])).toEqual([
      "pause check: 3.1% of starts off a pause, over 3.0%",
    ]);
  });

  it("turns away a surah that fits better with every start moved over 1.5 s, unless the opinions that time it agree with 98% of its starts", () => {
    // A recording whose surah's 50 starts an opinion times (our own alignment), agreeing on `agreed` of them.
    const recording = (surah: number, agreed: number) => [
      ...starts(1000, "pause"),
      ...starts(agreed, "pause", true, surah),
      ...starts(50 - agreed, "pause", false, surah),
    ];
    expect(pauseCheckProblems(recording(112, 0), [{ surah: 112, shift: -1500 }])).toEqual([]);
    expect(pauseCheckProblems(recording(94, 0), [{ surah: 94, shift: 1550 }])).toEqual([
      "pause check: 94 Ash-Sharh fits better with every start 1.6 s later",
    ]);
    // Raad Al-Kurdi's Az-Zalzalah fits 3 s later, but our own alignment agrees with its starts as they are.
    expect(pauseCheckProblems(recording(99, 49), [{ surah: 99, shift: 3000 }])).toEqual([]);
    expect(pauseCheckProblems(recording(99, 48), [{ surah: 99, shift: 3000 }])).toEqual([
      "pause check: 99 Az-Zalzalah fits better with every start 3.0 s later",
    ]);
  });
});

describe("pauseCheckProblems, where opinions time at least half the starts", () => {
  it("holds a recording to the opinions' check from half its starts timed by one", () => {
    // Every start joined: too few in a pause for the pause check, and too few confirmed for the opinions'.
    const timed = (n: number) => [...starts(n, "joined", false), ...starts(1000 - n, "joined")];
    expect(pauseCheckProblems(timed(500), [])).toEqual(["pause check: 0.00% of starts confirmed, under 98.0%"]);
    expect(pauseCheckProblems(timed(499), [])).toEqual(["pause check: 0.0% of starts in a pause, under 90.0%"]);
  });

  it("passes 98% of starts confirmed and 0.37% errors, as Abdullah Basfar's 23 of 6,236, and no fewer or more", () => {
    // Confirmed in a pause or by an opinion; an error is off a pause with no opinion agreeing.
    const recording = (confirmed: number, errors: number) => [
      ...starts(confirmed - 100, "pause", false),
      ...starts(100, "joined", true),
      ...starts(errors, "off", false),
      ...starts(6236 - confirmed - errors, "joined", false),
    ];
    expect(pauseCheckProblems(recording(6112, 23), [])).toEqual([]);
    expect(pauseCheckProblems(recording(6111, 23), [])).toEqual(["pause check: 98.0% of starts confirmed, under 98.0%"]);
    expect(pauseCheckProblems(recording(6112, 24), [])).toEqual([
      "pause check: 24 starts (0.38%) off a pause with no opinion agreeing, over 0.37%",
    ]);
  });

  it("says how many of a shifted surah's starts the opinions agree on", () => {
    const recording = [...starts(1000, "pause", true), ...starts(3, "pause", true, 94), ...starts(5, "pause", false, 94)];
    expect(pauseCheckProblems(recording, [{ surah: 94, shift: 2600 }])).toEqual([
      "pause check: 94 Ash-Sharh fits better with every start 2.6 s later, and the second opinion agrees on only 3 of its 8 starts",
    ]);
  });

  it("finds nothing to hold a recording without starts to", () => {
    expect(pauseCheckProblems([], [{ surah: 1, shift: 3000 }])).toEqual([]);
  });
});

describe("startsIn", () => {
  it("takes every pass's start but the basmala's, with its verdict, a later pass marked, and the opinion's word", () => {
    // The basmala, ayat 1 and 2, then ayah 1 again; pauses before each voice but ayah 2's, which is joined.
    const pauses: [number, number][] = [
      [0, 900],
      [4000, 5100],
      [12_000, 13_100],
    ];
    const found = startsIn(
      108,
      [
        [0, 1000, 4000],
        [1, 5200, 9000],
        [2, 9050, 12_000],
        [1, 13_200, 16_000],
      ],
      pauses,
      (ayah, voice) => (ayah === 2 ? null : voice > 10_000),
    );
    expect(found.map(({ ayah, again, verdict, agreed }) => ({ ayah, again, verdict, agreed }))).toEqual([
      { ayah: 1, again: false, verdict: "pause", agreed: false },
      { ayah: 2, again: false, verdict: "joined", agreed: null },
      { ayah: 1, again: true, verdict: "pause", agreed: true },
    ]);
  });
});
