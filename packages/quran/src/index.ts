// The Quran's text as DigitalKhatt writes it for the New Madina font, which
// draws the ayat and the surah names. scripts/quran/extract.ts writes text/
// from DigitalKhatt's mushaf lines at the commit the font is pinned to, a file
// per surah, and checks that every ayah's letters match the QPC Hafs text; see
// docs/quran.md. Never edit it by hand. Each ayah comes with its words' widths
// in New Madina, so the ayat page breaks its lines without measuring them.
import basmala from "../text/basmala.json";
import type { Widths } from "./loader.ts";

/** «بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ», shown above every surah but Al-Fatihah, where it is ayah 1, and At-Tawbah. */
export const BASMALA: string = basmala.text;
/** The basmala's words' widths, as the ayat page sets it above a surah: without an end mark. */
export const BASMALA_WIDTHS = basmala.widths as unknown as Widths;

// The phones have every surah's text at once (text.native.ts); the web loads a surah's when it is shown
// (text.web.ts), and Node when it is asked for (text.ts).
export { loadSurahText, surahText } from "./text";
export type { SurahText, Widths } from "./loader.ts";

export { search, type Match } from "./search.ts";
