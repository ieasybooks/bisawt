import { useEffect } from "react";
import { Platform } from "react-native";

/** The browser tab's title as the page changes; pages rendered ahead of time carry their own from generateMetadata. */
export function useTitle(title: string) {
  useEffect(() => {
    if (Platform.OS === "web") document.title = title;
  }, [title]);
}
