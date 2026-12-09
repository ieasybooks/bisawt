import { useEffect, useState } from "react";
import { AccessibilityInfo, Easing } from "react-native";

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
