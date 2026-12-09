// Web pages are rendered ahead of time, without a window: a browser first
// renders exactly what the server did, then again for its own window. The
// phones have their window from the start.
import { useSyncExternalStore } from "react";
import { Dimensions } from "react-native";

const subscribe = (listener: () => void) => Dimensions.addEventListener("change", listener).remove;
const width = () => Dimensions.get("window").width;

/** The window's width, safe to render with on every platform; 0 on the server, which lays out a phone. */
export function useWindowWidth(): number {
  return useSyncExternalStore(subscribe, width, () => 0);
}

/** Tablets and wide windows put the dial and the ayat side by side; phones keep them one at a time. */
export const WIDE = 700;

const nothing = () => () => {};

/** False while the server renders and while the browser hydrates its page; true after. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    nothing,
    () => true,
    () => false,
  );
}
