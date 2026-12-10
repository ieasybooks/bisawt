/** A surah's file in text/: ./001.json to ./114.json. */
export const fileOf = (surah: number) => `./${String(surah).padStart(3, "0")}.json`;

/**
 * Where a surah's text is loaded from its file, each surah once: `ayat` gives the ayat loaded so far, ayat[0]
 * being ayah 1, and `loadAyat` loads a surah's. A surah that failed to load, as with no connection, is asked for
 * again next time.
 */
export function loader(load: (file: string) => Promise<{ ayat: string[] }>) {
  const loaded = new Map<number, readonly string[]>();
  const loading = new Map<number, Promise<readonly string[]>>();
  return {
    ayat: (surah: number): readonly string[] | undefined => loaded.get(surah),
    loadAyat(surah: number): Promise<readonly string[]> {
      const known = loaded.get(surah);
      if (known) return Promise.resolve(known);
      let pending = loading.get(surah);
      if (!pending) {
        pending = load(fileOf(surah)).then(
          ({ ayat }) => {
            loaded.set(surah, ayat);
            return ayat;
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
