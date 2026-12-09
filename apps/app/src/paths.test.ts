import { SURAHS } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { isSurahPath, langOfPath, paths, surahOfSlug, surahSlug } from "./paths";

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
