// On the iPhone a back arrow promises the swipe in from the screen's edge. The
// ayat lie over the dial rather than in a stack of screens, so they answer it
// themselves: they follow the finger, fading as the dial comes back, and close
// when let go far enough or fast enough. Otherwise they settle back. Android's
// own back gesture closes them already.
import { useRef } from "react";
import { Animated, PanResponder, StyleSheet, useWindowDimensions, View } from "react-native";
import { ease, FADE_MS } from "../ui/motion";

/** How far in from the edge a swipe can start. */
const EDGE = 20;

export function SwipeBack({
  rtl,
  shown,
  swipe,
  onBack,
}: {
  rtl: boolean;
  /** The ayat page's 1 to the dial's 0, which the finger scrubs. */
  shown: Animated.Value;
  /** How far the finger has carried the ayat across. */
  swipe: Animated.Value;
  onBack(): void;
}) {
  const { width } = useWindowDimensions();
  const live = useRef({ rtl, width, onBack });
  live.current = { rtl, width, onBack };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const { rtl, width } = live.current;
        const along = Math.max(0, rtl ? -g.dx : g.dx);
        swipe.setValue(rtl ? -along : along);
        shown.setValue(1 - along / width);
      },
      onPanResponderRelease: (_, g) => {
        const { rtl, width, onBack } = live.current;
        const along = rtl ? -g.dx : g.dx;
        const speed = rtl ? -g.vx : g.vx;
        if (along > width / 3 || (along > 0 && speed > 0.35)) {
          Animated.timing(swipe, { toValue: rtl ? -width : width, duration: FADE_MS, easing: ease, useNativeDriver: true }).start();
          onBack();
        } else settle();
      },
      onPanResponderTerminate: () => settle(),
    }),
  ).current;

  function settle() {
    Animated.parallel([
      Animated.spring(swipe, { toValue: 0, overshootClamping: true, useNativeDriver: true }),
      Animated.timing(shown, { toValue: 1, duration: FADE_MS, easing: ease, useNativeDriver: true }),
    ]).start();
  }

  return <View {...pan.panHandlers} style={[styles.edge, rtl ? styles.right : styles.left]} />;
}

const styles = StyleSheet.create({
  edge: { position: "absolute", top: 0, bottom: 0, width: EDGE },
  left: { left: 0 },
  right: { right: 0 },
});
