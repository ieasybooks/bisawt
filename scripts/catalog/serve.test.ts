import { expect, it } from "vitest";
import { movedTimings } from "./serve.ts";

it("moves mp3quran's timings onto a copy, and what falls before the copy's start to its start", () => {
  // archive.org's Abdul Basit begins 100 ms into mp3quran's file, the basmala's voice 50 ms in.
  expect(
    movedTimings(
      [
        [0, 50, 4000],
        [1, 4400, 9000],
      ],
      { offset: -100, drift: 0 },
    ),
  ).toEqual([
    [0, 0, 3900],
    [1, 4300, 8900],
  ]);
});
