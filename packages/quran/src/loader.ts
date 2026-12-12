import type { Widths } from "@bisawt/justify";

/** A surah's file in text/: ./001.json to ./114.json. */
export const fileOf = (surah: number) => `./${String(surah).padStart(3, "0")}.json`;

/** A surah's text: its ayat, `ayat[0]` being ayah 1, and each one's words' `widths`, its end mark and number the last word. */
export type SurahText = { ayat: readonly string[]; widths: readonly Widths[] };

/**
 * Where a surah's text is loaded from its file, each surah once: `surahText`
 * gives a surah's once it is loaded, and `loadSurahText` loads it. A surah that
 * failed to load, as with no connection, is asked for again next time.
 */
export function loader(load: (file: string) => Promise<SurahText>) {
  const loaded = new Map<number, SurahText>();
  const loading = new Map<number, Promise<SurahText>>();
  return {
    surahText: (surah: number): SurahText | undefined => loaded.get(surah),
    loadSurahText(surah: number): Promise<SurahText> {
      const known = loaded.get(surah);
      if (known) return Promise.resolve(known);
      let pending = loading.get(surah);
      if (!pending) {
        pending = load(fileOf(surah)).then(
          (text) => {
            loaded.set(surah, text);
            return text;
          },
          (error: unknown) => {
            loading.delete(surah);
            throw error;
          },
        );
        loading.set(surah, pending);
      }
      return pending;
    },
  };
}
