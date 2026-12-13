import { describe, expect, it } from "vitest";
import { RELEASE, requireAccepted, timingsOn, type TimedSurah } from "./mp3quran.ts";
import type { AyahTiming } from "./timings.ts";

const MAHER = "maher-muaiqly/r3";
const SHA256 = "82cba81f14ee7b0be369823a7048b9e7500b194e35b91c70b811f4f621df09d7";
const AYAHS: AyahTiming[] = [
  [1, 7721, 13850],
  [2, 14153, 20740],
];
const timed: TimedSurah = {
  word_timings: {
    audio: { sha256: SHA256, bytes: 758298 },
    duration_ms: "62616",
    // Ayah 2's first word heard twice: the reciter goes back to it.
    ayahs: {
      "1": { "1": [[7740, 8400, 1]], "2": [[8400, 13800, 1]] },
      "2": {
        "1": [
          [14170, 15000, 1],
          [21000, 21600, 2],
        ],
        "2": [[15000, 20700, 1]],
      },
    },
  },
  ayah_timings: { ayahs: AYAHS },
};

describe("timingsOn", () => {
  it("gives a surah's timings for the very file they were made on, with every time each ayah's words are heard", () => {
    const { entries, words } = timingsOn(MAHER, 1, SHA256, timed);
    expect(entries).toEqual(AYAHS);
    expect(words.map((heard) => heard && [...heard].sort(([a], [b]) => a - b))).toEqual([
      [
        [7740, 8400],
        [8400, 13800],
      ],
      [
        [14170, 15000],
        [15000, 20700],
        [21000, 21600],
      ],
    ]);
  });

  it("gives no words for the basmala, which the release doesn't time by word", () => {
    const withBasmala = { ...timed, ayah_timings: { ayahs: [[0, 1000, 7000], ...AYAHS] as AyahTiming[] } };
    expect(timingsOn(MAHER, 1, SHA256, withBasmala).words[0]).toBeNull();
  });

  it("stops the build on any other file", () => {
    const other = "0".repeat(64);
    expect(() => timingsOn(MAHER, 1, other, timed)).toThrow(
      `maher-muaiqly/r3: surah 1's file has sha256 ${other}, but release ${RELEASE} timed ${SHA256}.`,
    );
  });

  it("stops the build where the release has no timings for the surah", () => {
    expect(() => timingsOn(MAHER, 1, SHA256, undefined)).toThrow(`maher-muaiqly/r3: release ${RELEASE} has no timings for surah 1`);
  });
});

describe("requireAccepted", () => {
  it("lets a recording through when the release accepted every surah", () => {
    expect(() => requireAccepted(MAHER, new Map([1, 2, 3].map((s) => [s, "accepted"])), [1, 2, 3])).not.toThrow();
  });

  it("stops the build on a surah turned away or missing, saying why", () => {
    const verdicts = new Map([
      [1, "accepted"],
      [2, "rejected: wrong_surah"],
    ]);
    expect(() => requireAccepted(MAHER, verdicts, [1, 2, 3])).toThrow(
      `maher-muaiqly/r3: release ${RELEASE} doesn't accept the timings of surahs 2 (rejected: wrong_surah), 3 (not timed)`,
    );
  });
});
