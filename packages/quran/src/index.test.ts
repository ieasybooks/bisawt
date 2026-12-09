import { SURAHS } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { ayat, BASMALA, title } from "./index.ts";

test("every surah has as many ayat as the catalog counts", () => {
  expect(SURAHS.map((_, i) => ayat(i + 1).length)).toEqual(SURAHS.map((s) => s.ayat));
});

test("Al-Fatihah's first ayah is the basmala, and no other surah's is", () => {
  expect(ayat(1)[0]).toBe(BASMALA);
  expect(SURAHS.filter((_, i) => i > 0 && ayat(i + 1)[0] === BASMALA)).toEqual([]);
});

test("the headings are in order", () => {
  expect(title(1)).toBe("سُورَةُ الفَاتِحَةِ");
  expect(title(114)).toBe("سُورَةُ النَّاسِ");
});
