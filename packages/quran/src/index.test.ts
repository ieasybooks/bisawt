import { SURAHS } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { ayat, BASMALA, loadAyat } from "./index.ts";

const all = () => Promise.all(SURAHS.map((_, i) => loadAyat(i + 1)));

test("every surah has as many ayat as the catalog counts", async () => {
  expect((await all()).map((text) => text.length)).toEqual(SURAHS.map((s) => s.ayat));
});

test("Al-Fatihah's first ayah is the basmala, and no other surah's is", async () => {
  const text = await all();
  expect(text[0]![0]).toBe(BASMALA);
  expect(text.filter((ayat, i) => i > 0 && ayat[0] === BASMALA)).toEqual([]);
});

test("a surah's ayat are there once loaded", async () => {
  expect(await loadAyat(18)).toBe(ayat(18));
});
