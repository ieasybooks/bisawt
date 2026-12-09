import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { isLang, LANGS } from "../../i18n";
import { useScreenOptions } from "../../theme";

/** The web renders every page in both languages ahead of time. */
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export default function LangLayout() {
  const { lang } = useLocalSearchParams<{ lang: string }>();
  const screenOptions = useScreenOptions();
  if (!isLang(lang)) return <Redirect href="/" />;
  return <Stack screenOptions={screenOptions} />;
}
