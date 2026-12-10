import type { ReactNode, Ref } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewInstance, type ViewStyle } from "react-native";
import type { Lang } from "../i18n";
import { useTheme } from "../theme";
import { chosen } from "./a11y";
import { FIXED_SCALE, uiFont } from "./fonts";

/** The mocks' pill: filled, outlined in ink when chosen, or a quiet outline for Cancel. */
export function Chip({
  ref,
  label,
  lang,
  on,
  quiet,
  onPress,
  style,
  children,
}: {
  ref?: Ref<ViewInstance>;
  label: string;
  lang: Lang;
  on?: boolean;
  quiet?: boolean;
  /** Without it the chip is only shown, inside something pressable. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { palette } = useTheme();
  const Box = onPress ? Pressable : View;
  return (
    <Box
      ref={ref}
      onPress={onPress}
      accessibilityRole={onPress ? "button" : undefined}
      // Read in the chip's own language, which for a language's name isn't the interface's.
      {...(Platform.OS === "web" ? ({ lang } as object) : { accessibilityLanguage: lang })}
      {...(on === undefined || !onPress ? {} : chosen(on))}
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
      <Text
        style={{ fontFamily: uiFont(lang), color: palette.ink, fontSize: lang === "ar" ? 14 : 13 }}
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_SCALE}
      >
        {label}
      </Text>
    </Box>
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
});
