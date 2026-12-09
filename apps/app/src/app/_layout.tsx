import { useFonts } from "expo-font";
import { LocaleProvider, Stack } from "expo-router";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useLang, web } from "../lang";
import { ThemeProvider, useTheme } from "../theme";
import { Dir } from "../ui/Dir";
import { FONTS } from "../ui/fonts";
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
  const dir = lang === "ar" ? "rtl" : "ltr";
  // The web's checks wait for this before they touch a page rendered ahead of time.
  const hydrated = useHydrated();
  useEffect(() => {
    if (!web) return;
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.body.style.backgroundColor = palette.h;
  }, [lang, dir, palette.h]);
  return (
    <Dir
      dir={dir}
      lang={lang}
      style={{ flex: 1, backgroundColor: palette.h }}
      {...(web ? { dataSet: { hydrated: String(hydrated) } } : {})}
    >
      {/* The stack follows the reading direction: on iOS, Arabic pages slide in from the left. Its
          screens set the status bar, light on a dark sky. */}
      <LocaleProvider direction={dir}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "transparent" },
            statusBarStyle: palette.dark ? "light" : "dark",
          }}
        />
      </LocaleProvider>
    </Dir>
  );
}
