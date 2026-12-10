import { expect, test } from "vitest";
import { loadAyat } from "@bisawt/quran";
import { blocksOf, litBlock } from "./layout";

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
  const [, first] = blocksOf(18, await loadAyat(18));
  expect(first!.text).toContain("ا\u034F\u0654");
  expect(first!.spoken).toContain("أَنزَلَ");
  expect(first!.spoken).not.toContain("\u034F");
});

test("a screen reader gets no hamza where the drawing has a madd sign on an alef", async () => {
  const [, ...fatihah] = blocksOf(1, await loadAyat(1));
  expect(fatihah.at(-1)!.text).toContain("ا\u034F\u0653");
  expect(fatihah.at(-1)!.spoken).not.toContain("آ");
  expect(fatihah.at(-1)!.spoken.normalize("NFC")).toBe(fatihah.at(-1)!.spoken);
});
