import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native";

/** Whether the phone or browser asks for less motion: glides and fades then happen at once. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setReduce(on));
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}

/** The mocks' glide: eases in and out. */
export const glide = (k: number) => (1 - Math.cos(Math.PI * k)) / 2;

/** What enters or settles starts quickly and slows to rest, as in Shawared. */
export const ease = Easing.bezier(0.22, 1, 0.36, 1);

/** How long a page or a part of one takes to fade in or out, as in the mocks. */
export const FADE_MS = 350;

/** 0 to 1 as `on` turns true, over `ms`; at once with Reduce Motion. */
export function useFade(on: boolean, ms = FADE_MS): Animated.Value {
  const value = useRef(new Animated.Value(on ? 1 : 0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    const animation = Animated.timing(value, {
      toValue: on ? 1 : 0,
      duration: reduce ? 0 : ms,
      easing: ease,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [on, reduce, ms, value]);
  return value;
}

/** After you stop turning the dial or scrolling the ayat, they wait this long, then go back to the recitation. */
export const RETURN_MS = 4000;
