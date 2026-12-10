import { SURAHS } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { BASMALA, loadSurahText, surahText } from "./index.ts";

const all = () => Promise.all(SURAHS.map((_, i) => loadSurahText(i + 1)));

test("every surah has as many ayat as the catalog counts, each with its words' widths", async () => {
  const text = await all();
  expect(text.map(({ ayat }) => ayat.length)).toEqual(SURAHS.map((s) => s.ayat));
  expect(text.map(({ widths }) => widths.length)).toEqual(SURAHS.map((s) => s.ayat));
});

test("an ayah's widths are its words', its end mark one more, with a gap between each two", async () => {
  for (const { ayat, widths } of await all())
    ayat.forEach((ayah, i) => {
      const [words, gaps] = widths[i]!;
      expect(words).toHaveLength(ayah.split(" ").length + 1);
      expect(gaps).toHaveLength(words.length - 1);
    });
});

test("Al-Fatihah's first ayah is the basmala, and no other surah's is", async () => {
  const text = await all();
  expect(text[0]!.ayat[0]).toBe(BASMALA);
  expect(text.filter(({ ayat }, i) => i > 0 && ayat[0] === BASMALA)).toEqual([]);
});

test("a surah's text is there once loaded", async () => {
  expect(await loadSurahText(18)).toBe(surahText(18));
});
