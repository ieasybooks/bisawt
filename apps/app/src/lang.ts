// The interface's language: Arabic until the listener chooses English in the ⋯
// sheet. The phones' player keeps the choice, as the lock screen and the car
// show it too. The web's addresses name their language (/ar/…, /en/…), so each
// page can be rendered ahead of time in both: choosing one changes the
// address's, and a cookie keeps it for the addresses that name none, which the
// Worker answers (worker/serve.ts).
import { usePathname, useRouter } from "expo-router";
import { Platform } from "react-native";
import type { Lang } from "./i18n";
import { LANG_COOKIE, langOfCookie, langOfPath } from "./paths";
import { useLangChoice } from "./player";

export const web = Platform.OS === "web";

export function useLang(): Lang {
  const chosen = useLangChoice();
  const pathname = usePathname();
  return chosen?.lang ?? langOfPath(pathname) ?? langOfCookie(typeof document === "undefined" ? null : document.cookie);
}

/** Chooses the interface's language, in place: the phones keep it; on the web the address names it, and the cookie keeps it. */
export function useSetLang(): (lang: Lang) => void {
  const chosen = useLangChoice();
  const router = useRouter();
  if (chosen) return chosen.set;
  return (lang) => {
    document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
    // Unlike going to the other address, which remounts the page and puts its sheet away.
    router.setParams({ lang });
  };
}
