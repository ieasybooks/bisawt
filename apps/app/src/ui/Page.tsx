import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme";
import { gradientOf, STOPS } from "../theme/sky";
import { Grain } from "./Grain";
import { pageLaidOut } from "./launch";

/** The page's side margin, shared by the top bar, the sheets, search and the text pages so their edges line up. */
export const GUTTER = 24;

/** How far the top bar sits under the safe area, and the box of each button in it, on the listen page and the text pages alike. */
export const BAR_TOP = 14;
export const BAR_BUTTON = { width: 22, height: 44, alignItems: "center", justifyContent: "center" } as const;

/** A page's ground: the theme's sky from top to horizon, with the mocks' paper grain over it. */
export function Page({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.page, { backgroundColor: palette.h }, style]} onLayout={pageLaidOut}>
      <LinearGradient colors={gradientOf(palette)} locations={STOPS} style={StyleSheet.absoluteFill} />
      <Grain />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: "hidden" },
});
