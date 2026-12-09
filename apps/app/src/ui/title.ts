import { useEffect } from "react";
import { Platform } from "react-native";

/** The browser tab's title as the page changes. */
export function useTitle(title: string) {
  useEffect(() => {
    if (Platform.OS === "web") document.title = title;
  }, [title]);
}
