// The web's addresses, which the apps open too: /<lang> is the listen page,
// /<lang>/<reciter>/<surah>/<ayah> a surah's ayat in a reciter's voice.
import { SURAHS } from "@bisawt/catalog";
import type { Lang } from "./i18n";

/** Where Share's links point. */
export const SITE = "https://bisawt.ieasybooks.com";

/** A surah's part of an address, from its English name: al-kahf, ali-imran. */
export const surahSlug = (surah: number) =>
  SURAHS[surah - 1]!.en.toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-");

const BY_SLUG = new Map(SURAHS.map((_, i) => [surahSlug(i + 1), i + 1]));

/** The surah an address names, by its slug or its number. */
export function surahOfSlug(slug: string): number | null {
  const n = BY_SLUG.get(slug) ?? Number(slug);
  return Number.isInteger(n) && n >= 1 && n <= SURAHS.length ? n : null;
}

export const paths = {
  listen: (lang: Lang) => `/${lang}`,
  surah: (lang: Lang, reciter: string, surah: number, ayah?: number) => `/${lang}/${reciter}/${surahSlug(surah)}${ayah ? `/${ayah}` : ""}`,
  about: (lang: Lang) => `/${lang}/about`,
  support: (lang: Lang) => `/${lang}/support`,
  privacy: (lang: Lang) => `/${lang}/privacy`,
  terms: (lang: Lang) => `/${lang}/terms`,
};
