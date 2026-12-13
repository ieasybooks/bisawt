// The web's addresses, which the apps open too: /<lang> is the listen page,
// /<lang>/<reciter>/<surah>/<ayah> a surah's ayat in a reciter's voice.
import { SURAHS } from "@bisawt/catalog";
import { isLang, type Lang } from "./i18n";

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
  /** The page that leads to the apps in their stores, once one lists them (stores/stores.ts). */
  app: (lang: Lang) => `/${lang}/app`,
};

/** The language an address names, if it names one. */
export function langOfPath(pathname: string): Lang | null {
  const first = pathname.split("/")[1];
  return isLang(first) ? first : null;
}

/** The cookie the web keeps the listener's language in, for the addresses that name none: the bare domain and the not-found page. */
export const LANG_COOKIE = "lang";

/** The language a Cookie header keeps, or Arabic, the interface's own until the listener chooses. */
export function langOfCookie(cookie: string | null): Lang {
  const kept = cookie
    ?.split(";")
    .map((pair) => pair.trim().split("="))
    .find(([name]) => name === LANG_COOKIE)?.[1];
  return isLang(kept) ? kept : "ar";
}

/** The parts of a surah's address, /<lang>/<reciter>/<surah>[/<ayah>], as written; null for any other address. */
export function surahPathOf(pathname: string): { reciter: string; slug: string; ayah?: string } | null {
  const [lang, reciter, slug, ayah, ...rest] = pathname.split("/").filter(Boolean);
  return isLang(lang) && reciter && slug && rest.length === 0 ? { reciter, slug, ayah } : null;
}

export const isSurahPath = (pathname: string) => surahPathOf(pathname) !== null;

/**
 * Where a surah's address sends the player: its surah, in its reciter, or in the one `playing` while the catalog
 * doesn't list him yet (listen/address.ts), at its ayah if the surah has it. Null for an address that names no surah.
 */
export function playedAt(
  pathname: string,
  reciters: readonly { id: string }[],
  playing: string,
): { reciter: string; surah: number; ayah: number | null } | null {
  const address = surahPathOf(pathname);
  const surah = address && surahOfSlug(address.slug);
  if (!surah) return null;
  // An ayah the surah doesn't have counts as none, as in the rules; checked here, as a number past any ayah's would
  // reach the phones' players as one they can't hold.
  const ayah = Number(address.ayah);
  return {
    reciter: reciters.some((r) => r.id === address.reciter) ? address.reciter : playing,
    surah,
    ayah: Number.isInteger(ayah) && ayah >= 1 && ayah <= SURAHS[surah - 1]!.ayat ? ayah : null,
  };
}

/** Whether an address is the listen page's, /<lang>, in either language. */
export const isListenPath = (pathname: string) => langOfPath(pathname) !== null && pathname.split("/").filter(Boolean).length === 1;

/** Back where the listener came from, or to the listen page when a link opened this one. */
export function goBack(router: { canGoBack(): boolean; back(): void; replace(href: string): void }, lang: Lang) {
  if (router.canGoBack()) router.back();
  else router.replace(paths.listen(lang));
}
