import { breakLines, wordsAt, type Words } from "@bisawt/justify";
import { loadSurahText } from "@bisawt/quran";
import { expect, test } from "vitest";
import { blocksOf, largestSize, litBlock, plainLines, WIDEST, type Block } from "./layout";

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

/** Every surah's blocks, loaded once. */
let blocks: Promise<Block[]> | undefined;
const quran = () =>
  (blocks ??= Promise.all(Array.from({ length: 114 }, (_, i) => loadSurahText(i + 1))).then((texts) =>
    texts.flatMap((text, i) => blocksOf(i + 1, text)),
  ));

/** How wide words `start` to `end` are on a line, with the gaps between them. */
const widthOf = ({ widths, gaps }: Words, start: number, end: number) =>
  widths.slice(start, end).reduce((sum, w) => sum + w, 0) + gaps.slice(start, end - 1).reduce((sum, g) => sum + g, 0);

test("WIDEST is the Quran's widest word, with the end mark a line keeps with it, by the widths kept with the text", async () => {
  let widest = 0;
  for (const block of await quran()) {
    // At 1000 px, the font's own units; in a column with no room, each line is a word and the end mark it keeps.
    const words = wordsAt(block.text, block.widths, 1000);
    for (const [start, end] of breakLines(words, 0)) widest = Math.max(widest, widthOf(words, start, end));
  }
  expect(widest / 1000).toBe(WIDEST);
}, 30_000);

test("at the largest text size for a phone's column, an iPad's or the widest, no line of the Quran is wider than its column", async () => {
  const all = await quran();
  // Phones 320, 360, 375, 390 and 430 points wide; an iPad's beside the dial (820); the widest.
  for (const width of [264, 304, 319, 334, 374, 384, 600]) {
    const fontSize = largestSize(width);
    const over = all.flatMap((block) => {
      const words = wordsAt(block.text, block.widths, fontSize);
      return breakLines(words, width).filter(([start, end]) => widthOf(words, start, end) > width);
    });
    expect(over, `${width} px at ${fontSize}`).toEqual([]);
  }
}, 30_000);
