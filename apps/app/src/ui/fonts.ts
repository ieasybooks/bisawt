import { Inter_400Regular, Inter_500Medium } from "@expo-google-fonts/inter";
import { NotoKufiArabic_400Regular, NotoKufiArabic_500Medium } from "@expo-google-fonts/noto-kufi-arabic";
import type { Lang } from "../i18n";

/** New Madina: the ayat, and the surah names wherever they appear. */
export const MADINA = "DigitalKhatt";

/** The fonts the app waits for before its first page. */
export const FONTS = {
  NotoKufiArabic_400Regular,
  NotoKufiArabic_500Medium,
  Inter_400Regular,
  Inter_500Medium,
  [MADINA]: require("@bisawt/justify/madina.otf"),
};

/** The interface's font: Noto Kufi Arabic in Arabic, Inter in English, as in the mocks. */
export function uiFont(lang: Lang, weight: "regular" | "medium" = "regular"): string {
  if (lang === "ar") return weight === "medium" ? "NotoKufiArabic_500Medium" : "NotoKufiArabic_400Regular";
  return weight === "medium" ? "Inter_500Medium" : "Inter_400Regular";
}

/** A surah's name for New Madina, whose own space is a tenth of an em: a name of two words («آل عمران») gets a quarter-em space. */
export const madinaName = (name: string) => name.replace(/ /g, "\u2005");
