import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme";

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

export function Grain() {
  return <Image source={require("../../assets/grain.png")} resizeMode="repeat" style={styles.grain} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: "hidden" },
  // React Native Web's Image needs a size; the phones' fills the padding too only by its edges.
  grain: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, ...(Platform.OS === "web" && { width: "100%", height: "100%" }) },
});
