import { readFileSync } from "node:fs";
import { hasBasmala } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { withAyahEnd } from "@bisawt/justify";
import { quranText, readPages, textFiles, widthsOf } from "./extract.ts";

const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const heading = (surah: number) => `سُورَةُ ${surah}`;

/** A mushaf as DigitalKhatt's pages give it: Al-Fatihah's lines, then a page
 *  for each other surah with its heading, its basmala where it has one, and `lines`. */
function mushaf(fatihah: string[], lines = (surah: number): string[] => [`آية ${surah} ۝١`]): string[][] {
  const rest = Array.from({ length: 113 }, (_, i) => i + 2);
  return [[heading(1), ...fatihah], ...rest.map((n) => [heading(n), ...(hasBasmala(n) ? [BASMALA] : []), ...lines(n)])];
}

test("reads the pages as data", () => {
  const source = "let quranText = [\n  [\n    'سُورَةُ الفَاتِحَةِ',\n    'بِسْمِ ۝١',\n  ],\n  ['ٱلنَّاسِ ۝٦'],\n]\nexport { quranText };\n";
  expect(readPages(source)).toEqual([["سُورَةُ الفَاتِحَةِ", "بِسْمِ ۝١"], ["ٱلنَّاسِ ۝٦"]]);
});

test("turns away anything but lines in pages", () => {
  expect(() => readPages("let quranText = [['a', b]]")).toThrow("unexpected text");
  expect(() => readPages("let quranText = [['a\\'b']]")).toThrow("unexpected text");
  expect(() => readPages("let quranText = ['a']")).toThrow("unexpected text");
  expect(() => readPages("let quranText = [[['a']]]")).toThrow("unexpected text");
});

test("splits the lines into ayat at their marks, with each heading as the title", () => {
  const text = quranText(mushaf([`${BASMALA} ۝١ ٱلْحَمْدُ`, "لِلَّهِ ۝٢ ٱلرَّحْمَٰنِ ۝٣"]));
  expect(text.basmala).toBe(BASMALA);
  expect(text.surahs[0]).toEqual({ title: heading(1), ayat: [BASMALA, "ٱلْحَمْدُ لِلَّهِ", "ٱلرَّحْمَٰنِ"] });
  expect(text.surahs.slice(1).map((s) => s.ayat)).toEqual(Array.from({ length: 113 }, (_, i) => [`آية ${i + 2}`]));
  expect(text.surahs[113]!.title).toBe(heading(114));
});

test("keeps the basmala in a file, and each surah in its own, by number", () => {
  const files = textFiles(quranText(mushaf([`${BASMALA} ۝١ ٱلْحَمْدُ ۝٢`])));
  expect([...files.keys()]).toEqual(["basmala.json", ...Array.from({ length: 114 }, (_, i) => `${String(i + 1).padStart(3, "0")}.json`)]);
  expect(JSON.parse(files.get("basmala.json")!)).toEqual({ text: BASMALA, widths: widthsOf(BASMALA) });
  expect(JSON.parse(files.get("001.json")!)).toEqual({
    title: heading(1),
    ayat: [BASMALA, "ٱلْحَمْدُ"],
    widths: [widthsOf(withAyahEnd(BASMALA, 1)), widthsOf(withAyahEnd("ٱلْحَمْدُ", 2))],
  });
  expect(JSON.parse(files.get("114.json")!)).toEqual({ title: heading(114), ayat: ["آية 114"], widths: [widthsOf("آية 114 ۝١")] });
});

test("measures an ayah's words in the font's units: a width for each, its end mark last, and the gaps between", () => {
  const [widths, gaps] = widthsOf(withAyahEnd(BASMALA, 1));
  expect(widths).toHaveLength(5);
  expect(gaps).toHaveLength(4);
  expect([...widths, ...gaps].every(Number.isInteger)).toBe(true);
  // The basmala's meem tucks its tail toward ٱللَّهِ: that gap is narrower than a space, 100 units.
  expect(gaps[0]).toBeLessThan(100);
});

test("an ayah number out of turn, or a surah without its basmala line, is an error", () => {
  expect(() => quranText(mushaf([`${BASMALA} ۝١ ٱلْحَمْدُ ۝٣`]))).toThrow("1:3 follows ayah 1");
  const noBasmala = mushaf([`${BASMALA} ۝١`]);
  noBasmala[2]!.splice(1, 1);
  expect(() => quranText(noBasmala)).toThrow("3: no basmala under the heading");
  expect(() => quranText(mushaf([`${BASMALA} ۝١`], () => ["آية بلا علامة"]))).toThrow("ends inside an ayah");
});

test("the text files keep the widths the font gives their words", () => {
  const file = (name: string) => JSON.parse(readFileSync(new URL(`../../packages/quran/text/${name}`, import.meta.url), "utf8"));
  const basmala = file("basmala.json");
  expect(basmala.widths).toEqual(widthsOf(basmala.text));
  for (const surah of [1, 2, 18, 114]) {
    const { ayat, widths } = file(`${String(surah).padStart(3, "0")}.json`);
    ayat.forEach((ayah: string, i: number) => expect(widths[i]).toEqual(widthsOf(withAyahEnd(ayah, i + 1))));
  }
});
