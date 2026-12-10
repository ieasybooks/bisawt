import { loadSurahText } from "@bisawt/quran";
import { expect, test } from "vitest";
import { blocksOf, lineBreaks, litBlock } from "./layout";

const timing = (basmala: number | null) => ({ basmala, ayat: [641, 10049] });

test("the player's ayah is lit as it is", () => {
  expect(litBlock(67, 0, timing(100))).toBe(0);
  expect(litBlock(67, 2, timing(null))).toBe(2);
});

test("before the recitation, the basmala is lit where the recording says it", () => {
  expect(litBlock(67, null, timing(100))).toBe(0);
  expect(litBlock(67, null, undefined)).toBe(0);
});

test("before the recitation, ayah 1 is lit where the recording has no basmala, or the surah none above it", () => {
  expect(litBlock(67, null, timing(null))).toBe(1);
  expect(litBlock(1, null, timing(null))).toBe(1);
  expect(litBlock(9, null, timing(null))).toBe(1);
});

test("a screen reader gets each ayah's letters whole, where the drawing writes a hamza apart from its alef", async () => {
  const [, first] = blocksOf(18, await loadSurahText(18));
  expect(first!.text).toContain("ا\u034F\u0654");
  expect(first!.spoken).toContain("أَنزَلَ");
  expect(first!.spoken).not.toContain("\u034F");
});

test("a screen reader gets no hamza where the drawing has a madd sign on an alef", async () => {
  const [, ...fatihah] = blocksOf(1, await loadSurahText(1));
  expect(fatihah.at(-1)!.text).toContain("ا\u034F\u0653");
  expect(fatihah.at(-1)!.spoken).not.toContain("آ");
  expect(fatihah.at(-1)!.spoken.normalize("NFC")).toBe(fatihah.at(-1)!.spoken);
});

test("an ayah's lines break where the drawing breaks them: Al-Kahf 15 on a phone, eight words, eight, then two and the end mark", async () => {
  const block = blocksOf(18, await loadSurahText(18))[15]!;
  expect(lineBreaks(block, 334, 25).breaks).toEqual([
    [0, 8],
    [8, 16],
    [16, 19],
  ]);
});
