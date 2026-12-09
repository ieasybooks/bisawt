import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { isLang, LANGS } from "../../i18n";
import { useTheme } from "../../theme";

/** The web renders every page in both languages ahead of time. */
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export default function LangLayout() {
  const { lang } = useLocalSearchParams<{ lang: string }>();
  const { palette } = useTheme();
  if (!isLang(lang)) return <Redirect href="/" />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: "transparent" },
        statusBarStyle: palette.dark ? "light" : "dark",
      }}
    />
  );
}
