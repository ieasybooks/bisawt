import { expect, it } from "vitest";
import { entriesLight, lightDifferences } from "./light.ts";

const timeline = (...passes: [ayah: number, start: number][]) => passes.map(([ayah, start]) => ({ ayah, start }));

it("finds only the moments where two lights a moment apart part, as each changes", () => {
  const ours = timeline([0, 800], [1, 5800], [2, 10_800]);
  const theirs = timeline([0, 950], [1, 5950], [2, 10_950]);
  expect(lightDifferences(ours, theirs, 20_000)).toEqual([
    { start: 5800, ms: 150, ours: 1, theirs: 0 },
    { start: 10_800, ms: 150, ours: 2, theirs: 1 },
  ]);
});

it("finds a stretch lit differently, as where one aligner misses a return the other times", () => {
  // The reciter recites 3 and 4, goes back to 3 at 20 s and recites 4 again at 30 s; ours lights 4 all through.
  const ours = timeline([1, 0], [2, 5000], [3, 10_000], [4, 15_000]);
  const theirs = timeline([1, 0], [2, 5000], [3, 10_000], [4, 15_000], [3, 20_000], [4, 30_000]);
  expect(lightDifferences(ours, theirs, 40_000)).toEqual([{ start: 20_000, ms: 10_000, ours: 4, theirs: 3 }]);
});

it("compares nothing before both have begun, and runs a stretch to the end of the file", () => {
  const ours = timeline([1, 1000], [2, 5000]);
  const theirs = timeline([1, 3000]);
  expect(lightDifferences(ours, theirs, 9000)).toEqual([{ start: 5000, ms: 4000, ours: 2, theirs: 1 }]);
});

it("keeps one stretch while the two differ, whichever ayat each lights", () => {
  const ours = timeline([1, 0], [2, 10_000]);
  const theirs = timeline([1, 0], [2, 4000], [3, 6000], [1, 10_000], [2, 14_000]);
  expect(lightDifferences(ours, theirs, 20_000)).toEqual([{ start: 4000, ms: 10_000, ours: 1, theirs: 2 }]);
});

it("lights an aligner's ayah until the next entry where it starts within 2.5 s of the end, and no further", () => {
  expect(
    entriesLight([
      [1, 0, 4000],
      [2, 6500, 9000],
    ]),
  ).toEqual([
    { ayah: 1, start: 0 },
    { ayah: 2, start: 6500 },
    { ayah: null, start: 11_500 },
  ]);
  expect(
    entriesLight([
      [1, 0, 4000],
      [2, 6501, 9000],
    ]),
  ).toEqual([
    { ayah: 1, start: 0 },
    { ayah: null, start: 6500 },
    { ayah: 2, start: 6501 },
    { ayah: null, start: 11_500 },
  ]);
});

it("lights an aligner's ayah until the next entry, or a moment after it ends where none follows soon", () => {
  // QUA leaves out ayah 7 of Husary's Hud: 6 ends at 206.3 s and 8 begins at 248.3 s.
  expect(
    entriesLight([
      [6, 182_700, 206_300],
      [8, 248_300, 273_200],
      [9, 273_400, 280_000],
    ]),
  ).toEqual([
    { ayah: 6, start: 182_700 },
    { ayah: null, start: 208_800 },
    { ayah: 8, start: 248_300 },
    { ayah: 9, start: 273_400 },
    { ayah: null, start: 282_500 },
  ]);
});
