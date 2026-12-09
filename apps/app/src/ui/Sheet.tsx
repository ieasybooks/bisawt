// A sheet that rises from the bottom over a dimmed page, in the colour of the
// sky's horizon, as in the mocks. Drag its grip down, tap the page, press
// Escape or the back button to put it away.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, BackHandler, PanResponder, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, type Lang } from "../i18n";
import { useTheme } from "../theme";
import { ease, useReduceMotion } from "./motion";
import { Grain } from "./Grain";
import { GUTTER } from "./Page";

const web = Platform.OS === "web";

export function Sheet({
  open,
  onClose,
  lang,
  tall,
  children,
}: {
  open: boolean;
  onClose(): void;
  lang: Lang;
  /** A list that takes the page down to just under the top. */
  tall?: boolean;
  children: ReactNode;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const shown = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(open);
  const [height, setHeight] = useState(800);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (open) setMounted(true);
    drag.setValue(0);
    const animation = Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduce ? 0 : 340, easing: ease, useNativeDriver: !web });
    animation.start(({ finished }) => finished && !open && setMounted(false));
    return () => animation.stop();
  }, [open, reduce, shown, drag]);

  useEffect(() => {
    if (!open) return;
    if (web) {
      const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    }
    const back = BackHandler.addEventListener("hardwareBackPress", () => (close.current(), true));
    return () => back.remove();
  }, [open]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 80 || g.vy > 0.8) close.current();
        else Animated.spring(drag, { toValue: 0, overshootClamping: true, useNativeDriver: !web }).start();
      },
    }),
  ).current;

  if (!mounted) return null;
  const translateY = Animated.add(shown.interpolate({ inputRange: [0, 1], outputRange: [height + 40, 0] }), drag);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? "auto" : "none"}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim, opacity: shown }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t(lang, "close")} />
      </Animated.View>
      <Animated.View
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          { backgroundColor: palette.sheet, paddingBottom: tall ? 0 : Math.max(insets.bottom, 16) + 20, transform: [{ translateY }] },
          tall && { top: insets.top + 10 },
        ]}
      >
        <Grain />
        <View {...pan.panHandlers} style={styles.grip}>
          <View style={[styles.handle, { backgroundColor: palette.ink }]} />
        </View>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    // On a wide screen the sheet keeps a phone's width, in the middle.
    maxWidth: 560,
    marginHorizontal: "auto",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: GUTTER,
    overflow: "hidden",
  },
  grip: { paddingTop: 8, paddingBottom: 8, alignItems: "center" },
  handle: { width: 36, height: 5, borderRadius: 3, opacity: 0.2 },
});
