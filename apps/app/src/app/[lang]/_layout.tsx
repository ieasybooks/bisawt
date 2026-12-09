import { Redirect, Stack, useLocalSearchParams } from "expo-router";

/** The web renders every page in both languages ahead of time. */
export function generateStaticParams() {
  return [{ lang: "ar" }, { lang: "en" }];
}

export default function LangLayout() {
  const { lang } = useLocalSearchParams<{ lang: string }>();
  if (lang !== "ar" && lang !== "en") return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />;
}
