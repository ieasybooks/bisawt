import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import type { Lang } from "../i18n";
import { useTheme } from "../theme";
import { uiFont } from "./fonts";

/** The mocks' pill: filled, outlined in ink when chosen, or a quiet outline for Cancel. */
export function Chip({
  label,
  lang,
  on,
  quiet,
  onPress,
  style,
  children,
}: {
  label: string;
  lang: Lang;
  on?: boolean;
  quiet?: boolean;
  onPress(): void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { palette } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={[
        styles.chip,
        {
          backgroundColor: on || quiet ? "transparent" : palette.fill,
          borderColor: on ? palette.ink : quiet ? palette.line : "transparent",
        },
        style,
      ]}
    >
      {children}
      <Text style={[styles.label, { fontFamily: uiFont(lang), color: palette.ink, fontSize: lang === "ar" ? 13.5 : 13 }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  label: {},
});
