import { Inter_400Regular, Inter_500Medium } from "@expo-google-fonts/inter";
import { NotoKufiArabic_400Regular, NotoKufiArabic_500Medium } from "@expo-google-fonts/noto-kufi-arabic";
import type { Lang } from "../i18n";

/** New Madina: the ayat, and the surah names wherever they appear. */
export const MADINA = "DigitalKhatt";
/** Its file: a path on the web, an asset the phones resolve. */
export const MADINA_FILE: string | number = require("@bisawt/justify/madina.otf");
/** Its line, its ascent and descent (1500 and 700 units of 1000), in ems. */
export const MADINA_LINE = 2.2;

/** The fonts the app waits for before its first page. */
export const FONTS = {
  NotoKufiArabic_400Regular,
  NotoKufiArabic_500Medium,
  Inter_400Regular,
  Inter_500Medium,
  [MADINA]: MADINA_FILE,
};

/** The interface's font: Noto Kufi Arabic in Arabic, Inter in English, as in the mocks. */
export function uiFont(lang: Lang, weight: "regular" | "medium" = "regular"): string {
  if (lang === "ar") return weight === "medium" ? "NotoKufiArabic_500Medium" : "NotoKufiArabic_400Regular";
  return weight === "medium" ? "Inter_500Medium" : "Inter_400Regular";
}

/**
 * The most the phone's text size grows the words in a box of fixed height (the top bars, the pills,
 * the line under the ring, the search field), which past it cut their letters off. Lists and pages
 * grow with it.
 */
export const FIXED_SCALE = 1.3;

/** Captions, notes and the line under the ring. Arabic reads smaller than Latin at the same size, so it never goes under 13. */
export const captionSize = (lang: Lang) => (lang === "ar" ? 13 : 12);

/** A surah's name for New Madina, whose own space is a tenth of an em: a name of two words («آل عمران») gets a quarter-em space. */
export const madinaName = (name: string) => name.replace(/ /g, "\u2005");

/**
 * A surah's name in New Madina at `fontSize`, taking `room` points of height. Its letters reach far
 * above an ordinary line (the ك of «الكهف» a whole em over the baseline), and the phones cut whatever
 * passes the top of a line set shorter than the font's own. So the text keeps the font's line and gives
 * the difference back as negative margins, which leaves its baseline where the web always had it.
 */
export function madinaText(fontSize: number, room: number) {
  const line = Math.ceil(fontSize * MADINA_LINE);
  return { fontFamily: MADINA, fontSize, lineHeight: line, marginVertical: (room - line) / 2 };
}
