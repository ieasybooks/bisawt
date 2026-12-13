import { expect, it } from "vitest";
import { sizeMatchesMs } from "./survey.ts";

it("vouches for a file whose playing time is within 100 ms and 0.01% of what its size says, and no further", () => {
  // An hour may be 100 ms and 0.01% (360 ms) off: 460 ms.
  expect(sizeMatchesMs(3_600_460, 3_600_000)).toBe(true);
  expect(sizeMatchesMs(3_599_540, 3_600_000)).toBe(true);
  expect(sizeMatchesMs(3_600_461, 3_600_000)).toBe(false);
});
