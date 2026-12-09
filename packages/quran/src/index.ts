// The Quran's text as DigitalKhatt writes it for the New Madina font, which
// draws the ayat and the surah names. scripts/quran/extract.ts writes text.json
// from DigitalKhatt's mushaf lines at the commit the font is pinned to, and
// checks that every ayah's letters match the QPC Hafs text; see docs/quran.md.
// Never edit it by hand.
import text from "../text.json";

/** «بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ», shown above every surah but Al-Fatihah, where it is ayah 1, and At-Tawbah. */
export const BASMALA: string = text.basmala;

/** A surah's ayat, ayat[0] being ayah 1. */
export const ayat = (surah: number): readonly string[] => text.surahs[surah - 1]!.ayat;

/** The surah's heading as the mushaf writes it: «سُورَةُ الفَاتِحَةِ». */
export const title = (surah: number): string => text.surahs[surah - 1]!.title;

export { search, type Match } from "./search.ts";
