import type { State } from "@bisawt/player";
import { expect, test } from "vitest";
import { chosen } from "./chosen";

// Alafasy's Al-Kahf playing.
const state: State = { reciter: "alafasy", surah: 18, ayah: 12, playing: true, places: {}, sleep: { kind: "off" }, recent: [] };
const now = 1000;

test("a surah and a reciter play that surah in his voice", () => {
  expect(chosen({ kind: "pair", surah: 18, reciter: "sudais" }, state, true, now)).toEqual({
    type: "playSurah",
    surah: 18,
    reciter: "sudais",
    now,
  });
});

test("a surah and a reciter that can't play now say why, as the dial does", () => {
  // Offline, and Sudais's Al-Kahf isn't on the phone.
  expect(chosen({ kind: "pair", surah: 18, reciter: "sudais" }, state, false, now)).toEqual({ cantPlay: 18 });
  expect(chosen({ kind: "pair", surah: 19, reciter: "alafasy" }, state, false, now)).toEqual({ cantPlay: 19 });
});

test("a surah alone, or with the reciter in hand, plays in the voice in hand", () => {
  const plays = { type: "playSurah", surah: 19, now };
  expect(chosen({ kind: "surah", surah: 19 }, state, true, now)).toEqual(plays);
  expect(chosen({ kind: "pair", surah: 19, reciter: "alafasy" }, state, true, now)).toEqual(plays);
  expect(chosen({ kind: "surah", surah: 19 }, state, false, now)).toEqual({ cantPlay: 19 });
});

test("a reciter alone carries the surah in hand on in his voice, and the one in hand does nothing", () => {
  expect(chosen({ kind: "reciter", reciter: "sudais" }, state, true, now)).toEqual({ type: "switchReciter", reciter: "sudais" });
  expect(chosen({ kind: "reciter", reciter: "alafasy" }, state, true, now)).toBeNull();
});
