import { describe, expect, it } from "vitest";
import { agreement, confirmedProblems, movedOpinion, ourAlignment, voiceStarts, type Opinion, type Starts } from "./secondOpinion.ts";

/** The same starts, ayah 1 first, in four surahs: an opinion's way of placing a start is measured on the three
 *  besides the one judged. */
const surah = (...ms: number[]): Starts => new Map([1, 2, 3, 4].map((s) => [s, new Map(ms.map((at, i) => [i + 1, at]))]));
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

  const first = (ayah: number) => v4.get(1)!.get(ayah)!;

  it("agrees within 250 ms, less the opinion's own way of placing a start", () => {
    // This aligner puts every start 120 ms before mp3quran's, and is 600 ms off on ayah 4.
    const { agrees } = agreement([opinion(surah(880, 4880, 8880, 13600, 16880))], v4);
    expect([1, 2, 3, 4, 5].map((ayah) => agrees(1, ayah, first(ayah)))).toEqual([true, true, true, false, true]);
  });

  it("takes any opinion's agreement, and has none for an ayah no opinion times", () => {
    const qua = opinion(surah(1000, 5000, 9000, 13600));
    const other = opinion(surah(1040, 5040, 9040, 13040, 17040));
    const { agrees } = agreement([qua, other], v4);
    expect([1, 2, 3, 4, 5].map((ayah) => agrees(1, ayah, first(ayah)))).toEqual([true, true, true, true, true]);
    expect(agreement([qua], v4).agrees(1, 5, first(5))).toBeNull();
    expect(agreement([], v4).agrees(1, 1, first(1))).toBeNull();
  });

  it("never lets the surah judged set the opinion's way of placing a start, and needs three others to measure it", () => {
    // The aligner's eight starts of Az-Zalzalah are all 3 s early; an alignment of that surah alone can't tell, as
    // its median difference would be the very shift, and so can't confirm them.
    const truth = [5000, 9000, 13000, 17000, 21000, 25000, 29000, 33000];
    const early = (surahs: number[], shifted: number) =>
      new Map(surahs.map((s) => [s, new Map(truth.map((at, i) => [i + 1, s === shifted ? at - 3000 : at]))]));
    const ours = (surahs: number[]) => opinion(new Map(surahs.map((s) => [s, new Map(truth.map((at, i) => [i + 1, at + 120]))])));
    const alone = agreement([ours([99])], early([99], 99));
    expect(truth.map((at, i) => alone.agrees(99, i + 1, at - 3000))).toEqual(truth.map(() => null));
    // Timing it among other surahs it measures the opinion's way (120 ms late) on those, and the shift shows.
    const among = agreement([ours([96, 97, 98, 99])], early([96, 97, 98, 99], 99));
    expect(truth.map((at, i) => among.agrees(99, i + 1, at - 3000))).toEqual(truth.map(() => false));
    expect(truth.map((at, i) => among.agrees(98, i + 1, at))).toEqual(truth.map(() => true));
    expect(among.offset(0, 99)).toBe(120);
    // With only two others, one of them could set it.
    expect(agreement([ours([97, 98, 99])], early([97, 98, 99], 99)).agrees(99, 1, 2000)).toBeNull();
  });

  it("confirms a later pass by an opinion that times every pass, at any of its starts of that ayah", () => {
    // Ayah 2 recited again at 21 s. QUA's timeline has both passes; another aligner, timing each ayah once, the first.
    const timeline: Opinion = {
      ...opinion(surah(950, 4950, 8950, 12950, 16950)),
      timelines: new Map([
        [
          1,
          {
            entries: [
              [1, 950, 4500],
              [2, 4950, 8500],
              [3, 8950, 12500],
              [4, 12950, 16500],
              [5, 16950, 20500],
              [2, 20950, 24500],
            ],
            words: [],
          },
        ],
      ]),
    };
    expect(agreement([timeline], v4).agrees(1, 2, 21000)).toBe(true);
    expect(agreement([opinion(surah(1000, 5000, 9000, 13000, 17000))], v4).agrees(1, 2, 21000)).toBe(false);
    expect(agreement([timeline], v4).heard(1, 2)).toEqual([[5000, 21000]]);
  });
});

describe("movedOpinion", () => {
  it("moves every start and pass onto the file served", () => {
    const moved = movedOpinion(
      { source: "test", starts: surah(1000), timelines: new Map([[1, { entries: [[1, 1000, 4000]], words: [[[1100, 1900]]] }]]) },
      (_, ms) => ms + 25,
    );
    expect(moved.starts.get(1)!.get(1)).toBe(1025);
    expect(moved.timelines!.get(1)).toEqual({ entries: [[1, 1025, 4025]], words: [[[1125, 1925]]] });
  });
});

describe("ourAlignment", () => {
  it("times only the very file it heard", () => {
    const zalzalah = { surah: 99, bytes: 0, path: "", sha256: "7cfc265a12e1e6a902b27a1f0078cf075c6a6cb9fd7107e9783bdcc5c6fa6e6b" };
    expect(ourAlignment("qua/raad_al_kurdi_yt", [zalzalah])?.starts.get(99)?.size).toBe(8);
    expect(ourAlignment("qua/raad_al_kurdi_yt", [{ ...zalzalah, sha256: "0".repeat(64) }])).toBeNull();
    expect(ourAlignment("maher-muaiqly/r3", [zalzalah])).toBeNull();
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
