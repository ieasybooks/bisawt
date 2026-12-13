import { SURAHS } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { isListenPath, isSurahPath, langOfCookie, langOfPath, paths, playedAt, surahOfSlug, surahPathOf, surahSlug } from "./paths";

test("every surah has its own slug, which leads back to it", () => {
  const slugs = SURAHS.map((_, i) => surahSlug(i + 1));
  expect(new Set(slugs).size).toBe(SURAHS.length);
  slugs.forEach((slug, i) => {
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(surahOfSlug(slug)).toBe(i + 1);
  });
});

test("an address names the reciter, the surah and the ayah", () => {
  expect(paths.surah("en", "alafasy", 18, 10)).toBe("/en/alafasy/al-kahf/10");
  expect(paths.surah("ar", "muaiqly", 3)).toBe("/ar/muaiqly/ali-imran");
  expect(surahOfSlug("18")).toBe(18);
  expect(surahOfSlug("115")).toBeNull();
  expect(surahOfSlug("kahf")).toBeNull();
});

test("an address says its language, and whether it is a surah's", () => {
  expect([paths.surah("ar", "alafasy", 18, 10), paths.about("en"), "/fr/about", "/"].map(langOfPath)).toEqual(["ar", "en", null, null]);
  expect(
    [paths.surah("en", "alafasy", 18), paths.surah("en", "alafasy", 18, 10), paths.listen("en"), paths.about("en")].map(isSurahPath),
  ).toEqual([true, true, false, false]);
});

test("the language kept in the cookie is the one chosen, Arabic until one is", () => {
  expect(langOfCookie("lang=en")).toBe("en");
  expect(langOfCookie("theme=dark; lang=en; other=1")).toBe("en");
  expect(["lang=ar", "lang=fr", "slang=en", "", null].map(langOfCookie)).toEqual(["ar", "ar", "ar", "ar", "ar"]);
});

test("the listen page's address is its language alone, either one", () => {
  expect([paths.listen("ar"), paths.listen("en"), paths.about("en"), paths.surah("en", "alafasy", 18), "/"].map(isListenPath)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
});

test("a surah's address gives back its parts", () => {
  expect(surahPathOf(paths.surah("ar", "alafasy", 18, 10))).toEqual({ reciter: "alafasy", slug: "al-kahf", ayah: "10" });
  expect(surahPathOf(paths.surah("en", "muaiqly", 3))).toEqual({ reciter: "muaiqly", slug: "ali-imran", ayah: undefined });
  expect([paths.about("en"), "/fr/alafasy/al-kahf", "/en/alafasy/al-kahf/10/more"].map(surahPathOf)).toEqual([null, null, null]);
});

test("a link sends the player to its ayah only if its surah has it", () => {
  const ayahOf = (ayah: string) => playedAt(`/en/alafasy/al-kahf/${ayah}`, [{ id: "alafasy" }], "muaiqly")?.ayah;
  expect(["1", "10", "110"].map(ayahOf)).toEqual([1, 10, 110]);
  // Past Al-Kahf's 110 ayat, and past what the phones' players can hold, which Android's took for ayah 10.
  expect(["111", "0", "-3", "2.5", "4294967306", "100000000000000000000"].map(ayahOf)).toEqual([null, null, null, null, null, null]);
  expect(playedAt("/en/alafasy/al-kahf", [{ id: "alafasy" }], "muaiqly")).toEqual({ reciter: "alafasy", surah: 18, ayah: null });
});
