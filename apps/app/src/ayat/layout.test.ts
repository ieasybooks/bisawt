import { loadSurahText } from "@bisawt/quran";
import { expect, test } from "vitest";
import { blocksOf, litBlock, plainLines } from "./layout";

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

/** Each line of a block's plain text: its words, and whether it is justified across the column. */
const plainOf = (...[block, width, fontSize]: Parameters<typeof plainLines>) =>
  plainLines(block, width, fontSize).map(({ text, justified }) => [text.split(" ").length, justified]);

test("the plain text has the drawing's lines: Al-Kahf 15 on a phone, eight words across, eight, then two and the end mark centred", async () => {
  const block = blocksOf(18, await loadSurahText(18))[15]!;
  expect(plainOf(block, 334, 25)).toEqual([
    [8, true],
    [8, true],
    [3, false],
  ]);
});

test("the plain text centres a line of one word, as the drawing does, though it isn't the ayah's last", async () => {
  // Al-Baqarah 191 at twice the text size: its second line is one word.
  const block = blocksOf(2, await loadSurahText(2)).find(({ ayah }) => ayah === 191)!;
  expect(plainOf(block, 334, 50).slice(0, 3)).toEqual([
    [2, true],
    [1, false],
    [3, true],
  ]);
});
