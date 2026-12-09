// The Quran's text as DigitalKhatt writes it for the New Madina font, which
// draws the ayat and the surah names. text.json comes from
// DigitalKhatt/digitalkhatt-js at be4e771 (the commit the font is pinned to),
// apps/site-angular/src/app/services/quran_text_madina.ts: its mushaf lines
// split into ayat at the ayah marks, with the basmala lines before 112 surahs
// taken out. Its letters match the QPC Hafs text in all 6,236 ayat.
import text from "../text.json";

/** «بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ», shown above every surah but Al-Fatihah, where it is ayah 1, and At-Tawbah. */
export const BASMALA: string = text.basmala;

/** A surah's ayat, ayat[0] being ayah 1. */
export const ayat = (surah: number): readonly string[] => text.surahs[surah - 1]!.ayat;

/** The surah's heading as the mushaf writes it: «سُورَةُ الفَاتِحَةِ». */
export const title = (surah: number): string => text.surahs[surah - 1]!.title;
