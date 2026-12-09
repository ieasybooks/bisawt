import { useEffect, useRef } from "react";
import { Animated, Platform } from "react-native";
import { ease, useReduceMotion } from "../ui/motion";

/** 0 to 1 as `on` turns true, over the mocks' 350 ms; at once with Reduce Motion. */
export function useFade(on: boolean, ms = 350): Animated.Value {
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
