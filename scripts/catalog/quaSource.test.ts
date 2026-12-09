import { expect, it } from "vitest";
import type { QuaRow } from "./qua.ts";
import { quaEntries } from "./quaSource.ts";

const rows: QuaRow[] = [
  ["1:1", 6840, 12180, true, 380],
  ["1:2", 12560, 18220, true, 300],
  ["114:1", 4660, 8830, true, 0],
  ["114:2", 8830, 11270, true, 0],
  // A second pass at ayah 1, which the catalog doesn't follow yet.
  ["114:1", 11300, 15000, false, 0],
];
const specials = { "1": { basmala: { start_ms: 6840, end_ms: 12180 } }, "114": { basmala: { start_ms: 300, end_ms: 4180 } } };

it("takes each ayah's canonical row and the basmala, from where the surah starts in its audio", () => {
  expect(quaEntries(rows, specials, 114, 120)).toEqual([
    [0, 420, 4300],
    [1, 4780, 8950],
    [2, 8950, 11390],
  ]);
});

it("leaves Al-Fatihah's basmala as its ayah 1", () => {
  expect(quaEntries(rows, specials, 1, 280)).toEqual([
    [1, 7120, 12460],
    [2, 12840, 18500],
  ]);
});
