// The interface's language. The phones follow the phone's language; the web
// takes it from the address (/ar/…, /en/…), so each page can be rendered ahead
// of time in both.
import { getLocales } from "expo-localization";
import { usePathname } from "expo-router";
import { Platform } from "react-native";
import type { Lang } from "./i18n";

export const web = Platform.OS === "web";

/** Arabic on a phone or browser set to Arabic, English otherwise. */
export function preferredLang(): Lang {
  return getLocales()[0]?.languageCode === "ar" ? "ar" : "en";
}

/** The language a web address names, if it names one. */
export function langOfPath(pathname: string): Lang | null {
  const first = pathname.split("/")[1];
  return first === "ar" || first === "en" ? first : null;
}

export function useLang(): Lang {
  const pathname = usePathname();
  return (web && langOfPath(pathname)) || (web ? "ar" : preferredLang());
}
