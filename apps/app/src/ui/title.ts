import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Platform } from "react-native";

/** The browser tab's title while the page is the one in view, set again when it comes back into view. */
export function useTitle(title: string) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web") document.title = title;
    }, [title]),
  );
}
