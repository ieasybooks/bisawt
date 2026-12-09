import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme";
import { Grain } from "./Grain";

/** A page's ground: the theme's sky from top to horizon, with the mocks' paper grain over it. */
export function Page({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.page, { backgroundColor: palette.h }, style]}>
      <LinearGradient colors={[palette.t, palette.m, palette.l, palette.h]} locations={[0, 0.5, 0.93, 1]} style={StyleSheet.absoluteFill} />
      <Grain />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: "hidden" },
});
