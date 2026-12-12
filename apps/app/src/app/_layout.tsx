import { useFonts } from "expo-font";
import { LocaleProvider, Stack, usePathname } from "expo-router";
import { useEffect } from "react";
import { dirOf } from "../i18n";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useLang, web } from "../lang";
import { useKeptPage } from "../page";
import { ThemeProvider, useScreenOptions, useTheme } from "../theme";
import { Dir } from "../ui/Dir";
import { FONTS } from "../ui/fonts";
import "../ui/launch";
import { useHydrated } from "../ui/viewport";

export default function RootLayout() {
  const [loaded, error] = useFonts(FONTS);
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Root />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const lang = useLang();
  const { palette } = useTheme();
  const dir = dirOf(lang);
  // The web's checks wait for this before they touch a page rendered ahead of time.
  const hydrated = useHydrated();
  const screenOptions = useScreenOptions();
  useKeptPage(usePathname());
  useEffect(() => {
    if (!web) return;
    const root = document.documentElement;
    root.lang = lang;
    root.dir = dir;
    document.body.style.backgroundColor = palette.h;
    // The app bar above the page on phones' browsers takes the page's sky at its top, and its ink, hairline and
    // chips' fill (app/+html.tsx).
    root.style.setProperty("--sky-top", palette.t);
    root.style.setProperty("--ink", palette.ink);
    root.style.setProperty("--sep", palette.sep);
    root.style.setProperty("--fill", palette.fill);
  }, [lang, dir, palette.h, palette.t, palette.ink, palette.sep, palette.fill]);
  return (
    <Dir
      dir={dir}
      lang={lang}
      style={{ flex: 1, backgroundColor: palette.h }}
      {...(web ? { dataSet: { hydrated: String(hydrated) } } : {})}
    >
      {/* The stack follows the reading direction: on iOS, Arabic pages slide in from the left. The start
          page only sends on to the listen page in the interface's language, which shows at once. */}
      <LocaleProvider direction={dir}>
        <Stack screenOptions={screenOptions}>
          <Stack.Screen name="[lang]" options={{ animation: "none" }} />
        </Stack>
      </LocaleProvider>
    </Dir>
  );
}
