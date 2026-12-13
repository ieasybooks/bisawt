// A sheet that rises from the bottom over a dimmed page, in the colour of the
// sky's horizon, as in the mocks. Drag its grip down, tap the page, press
// Escape or the back button, or scrub with two fingers in VoiceOver, to put it
// away. A screen reader's focus moves into it as it opens, onto its name; the
// page that opens it hides what is behind it. It rises no higher than a tall
// sheet's top, and what doesn't fit under its grip scrolls, as in a short
// landscape window.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, type Lang } from "../i18n";
import { useTheme } from "../theme";
import { focusOn, hidden } from "./a11y";
import { useDismiss } from "./dismiss";
import { useReduceMotion } from "./motion";
import { Grain } from "./Grain";
import { GUTTER } from "./Page";

const web = Platform.OS === "web";
/** The pace of iOS's own sheets: a quick start, then a long, soft landing. */
const PACE = Easing.bezier(0.32, 0.72, 0, 1);
const RISE_MS = 460;
const FALL_MS = 320;

export function Sheet({
  open,
  onClose,
  lang,
  label,
  tall,
  ready = true,
  children,
}: {
  open: boolean;
  onClose(): void;
  lang: Lang;
  /** Its name, said as it opens. */
  label: string;
  /** A list that takes the page down to just under the top. */
  tall?: boolean;
  /** False while its contents still settle, such as a list scrolling to a row. It rises once they have. */
  ready?: boolean;
  children: ReactNode;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { height: screen } = useWindowDimensions();
  const shown = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  /** Its height once laid out. Until then it waits below the screen. */
  const [height, setHeight] = useState<number | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  /** What a screen reader's focus moves to as it opens: the panel on the web, its grip, named, on the phones. */
  const start = useRef<ViewInstance>(null);

  // It rises only once it is laid out with its contents in place, so no part of the rise happens
  // before there is anything to see. It falls from wherever a finger let it go.
  const waiting = open && (height === null || !ready);
  useEffect(() => {
    if (waiting) return;
    if (open) drag.setValue(0);
    const animation = Animated.timing(shown, {
      toValue: open ? 1 : 0,
      duration: reduce ? 0 : open ? RISE_MS : FALL_MS,
      easing: PACE,
      useNativeDriver: !web,
    });
    // Risen, it takes a screen reader's focus: TalkBack passes over what is still below the screen.
    animation.start(({ finished }) => {
      if (!finished) return;
      if (open) return focusOn(start.current);
      setMounted(false);
      setHeight(null);
    });
    return () => animation.stop();
  }, [open, waiting, reduce, shown, drag]);

  useDismiss(open, onClose);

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
  const below = (height ?? screen) + 40;
  const translateY = Animated.add(shown.interpolate({ inputRange: [0, 1], outputRange: [below, 0] }), drag);
  return (
    // Falling, it is gone for screen readers already.
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents={open ? "auto" : "none"}
      {...hidden(!open)}
      accessibilityViewIsModal={open}
      onAccessibilityEscape={onClose}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim, opacity: shown }]}>
        {/* On the web the keyboard and screen readers have Escape, and the dialog holds them in it. */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t(lang, "close")}
          {...(web ? { "aria-hidden": true, tabIndex: -1 } : {})}
        />
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, { top: insets.top + 10 }]} pointerEvents="box-none">
        <Animated.View
          ref={web ? start : undefined}
          onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
          {...(web ? { role: "dialog", "aria-label": label, tabIndex: -1 } : {})}
          style={[styles.sheet, { backgroundColor: palette.sheet, transform: [{ translateY }] }, tall && styles.tall, web && NO_OUTLINE]}
        >
          <Grain />
          <View
            ref={web ? undefined : start}
            {...pan.panHandlers}
            style={styles.grip}
            {...(web ? {} : { accessible: true, accessibilityRole: "header", accessibilityLabel: label })}
          >
            <View style={[styles.handle, { backgroundColor: palette.ink }]} />
          </View>
          {/* A tall sheet's list scrolls itself. */}
          {tall ? (
            children
          ) : (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 20 }]}
              showsVerticalScrollIndicator={false}
              // Still where it fits, as iOS would bounce it.
              alwaysBounceVertical={false}
            >
              {children}
            </ScrollView>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

/** The panel takes the keyboard's focus only to hand it on; the controls in it show theirs. */
const NO_OUTLINE = { outlineStyle: "none" } as object;

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    // On a wide screen the sheet keeps a phone's width, in the middle.
    maxWidth: 560,
    marginHorizontal: "auto",
    maxHeight: "100%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: GUTTER,
    overflow: "hidden",
  },
  tall: { top: 0 },
  /** Across the sheet's whole width, its contents within the margin, as a list's. */
  scroll: { flexGrow: 0, marginHorizontal: -GUTTER },
  content: { paddingHorizontal: GUTTER },
  grip: { paddingTop: 8, paddingBottom: 8, alignItems: "center" },
  handle: { width: 36, height: 5, borderRadius: 3, opacity: 0.2 },
});
