// Web pages are rendered ahead of time, without a window: a browser first
// renders exactly what the server did, then again for its own window. The
// phones have their window from the start.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dimensions, type ViewInstance } from "react-native";

const subscribe = (listener: () => void) => Dimensions.addEventListener("change", listener).remove;
const width = () => Dimensions.get("window").width;
const height = () => Dimensions.get("window").height;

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

/** Where a view sits in the window, the page it is on being the window's height. */
export type WindowPlace = { left: number; top: number; bottom: number; width: number; page: number };

/** Where the view given `ref` and `onLayout` sits in the window, once laid out. A taller or shorter window moves it without changing its own layout, so that measures it again. */
export function useWindowPlace() {
  const page = useSyncExternalStore(subscribe, height, () => 0);
  const ref = useRef<ViewInstance>(null);
  const [box, setBox] = useState<Omit<WindowPlace, "page"> | null>(null);
  const onLayout = useCallback(
    () =>
      ref.current?.measureInWindow((left, top, width, height) =>
        setBox((old) =>
          old?.left === left && old.top === top && old.bottom === top + height && old.width === width
            ? old
            : { left, top, bottom: top + height, width },
        ),
      ),
    [],
  );
  useEffect(() => void onLayout(), [page, onLayout]);
  const place: WindowPlace | null = box && page > 0 ? { ...box, page } : null;
  return { ref, onLayout, place };
}
