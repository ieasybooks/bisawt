import { describe, expect, it } from "vitest";
import { agreement, confirmedProblems, voiceStarts, type Opinion, type Starts } from "./secondOpinion.ts";

/** One surah's starts, ayah 1 first. */
const surah = (...ms: number[]): Starts => new Map([[1, new Map(ms.map((at, i) => [i + 1, at]))]]);
const opinion = (starts: Starts): Opinion => ({ source: "test", starts });

describe("voiceStarts", () => {
  it("takes each ayah's first pass, at its voice, and leaves the basmala out", () => {
    expect(
      voiceStarts([
        [0, 100, 3000],
        [1, 3200, 6000],
        [2, 6400, 9000],
        [1, 9300, 12000],
      ]),
    ).toEqual(
      new Map([
        [1, 3200],
        [2, 6400],
      ]),
    );
  });
});

describe("agreement", () => {
  const v4 = surah(1000, 5000, 9000, 13000, 17000);

  it("agrees within 250 ms, less the opinion's own way of placing a start", () => {
    // This aligner puts every start 120 ms before mp3quran's, and is 600 ms off on ayah 4.
    const agrees = agreement([opinion(surah(880, 4880, 8880, 13600, 16880))], v4);
    expect([1, 2, 3, 4, 5].map((ayah) => agrees(1, ayah))).toEqual([true, true, true, false, true]);
  });

  it("takes any opinion's agreement, and has none for an ayah no opinion times", () => {
    const qua = opinion(surah(1000, 5000, 9000, 13600));
    const other = opinion(surah(1040, 5040, 9040, 13040, 17040));
    const agrees = agreement([qua, other], v4);
    expect([1, 2, 3, 4, 5].map((ayah) => agrees(1, ayah))).toEqual([true, true, true, true, true]);
    expect(agreement([qua], v4)(1, 5)).toBeNull();
    expect(agreement([], v4)(1, 1)).toBeNull();
  });
});

describe("confirmedProblems", () => {
  it("passes a recording nearly all confirmed, with few starts off a pause unconfirmed", () => {
    expect(confirmedProblems({ total: 6236, confirmed: 6200, errors: 21 }, [{ surah: 114, shift: 1550, agreed: 6, of: 6 }])).toEqual([]);
  });

  it("turns away too few confirmed, too many errors, and a shifted surah the opinion doesn't back", () => {
    expect(confirmedProblems({ total: 6236, confirmed: 6100, errors: 10 }, [])).toEqual([
      "pause check: 97.8% of starts confirmed, under 98.0%",
    ]);
    expect(confirmedProblems({ total: 6236, confirmed: 6200, errors: 26 }, [])).toEqual([
      "pause check: 26 starts (0.42%) off a pause with no opinion agreeing, over 0.37%",
    ]);
    expect(confirmedProblems({ total: 6236, confirmed: 6230, errors: 0 }, [{ surah: 94, shift: 2600, agreed: 3, of: 8 }])).toEqual([
      "pause check: 94 Ash-Sharh fits better with every start 2.6 s later, and the second opinion agrees on only 3 of its 8 starts",
    ]);
  });
});
