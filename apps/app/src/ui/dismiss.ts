import { useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";

/** While `open`, Escape in a browser and the back button on Android put it away. */
export function useDismiss(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    if (Platform.OS === "web") {
      const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    }
    const back = BackHandler.addEventListener("hardwareBackPress", () => (close.current(), true));
    return () => back.remove();
  }, [open]);
}
