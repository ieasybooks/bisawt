import { expect, test } from "vitest";
import { audioErrors } from "./envelope.ts";

test("a broken cover picture isn't damage to the audio", () => {
  expect(audioErrors("[png @ 0x5f8c949eec80] Invalid PNG signature 0x474946383961C800.\n")).toBe("");
});

test("damage to the audio is still reported", () => {
  const stderr = "[png @ 0x1] Invalid PNG signature 0x4749.\n[mp3float @ 0x2] Header missing\n";
  expect(audioErrors(stderr)).toBe("[mp3float @ 0x2] Header missing");
});
