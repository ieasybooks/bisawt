// The lists in the sheets and search, as in the mocks: rows of a name over a
// caption, between hairlines, under quiet headings.
import { StyleSheet, Text } from "react-native";
import type { Lang } from "../i18n";
import { MUTED, SECONDARY, useTheme } from "../theme";
import { captionSize, uiFont } from "./fonts";
import { GUTTER } from "./Page";

export function ListHeading({ label, lang }: { label: string; lang: Lang }) {
  const { palette } = useTheme();
  return (
    <Text style={[list.heading, { fontFamily: uiFont(lang, "medium"), fontSize: captionSize(lang), color: palette.ink }]}>{label}</Text>
  );
}

export const list = StyleSheet.create({
  /** A sheet's list scrolls across the sheet's whole width, its rows within the margin. */
  scroll: { flex: 1, marginHorizontal: -GUTTER },
  content: { paddingHorizontal: GUTTER, paddingBottom: 40 },
  heading: { opacity: MUTED, paddingTop: 16, paddingBottom: 4, paddingHorizontal: 4 },
  /** With its hairline in the theme's separator colour. */
  row: { minHeight: 64, paddingHorizontal: 4, borderBottomWidth: 1 },
  name: { fontSize: 16, lineHeight: 25 },
  caption: { opacity: SECONDARY, marginTop: 1 },
});
