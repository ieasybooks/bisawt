// The app bar once the app runs (AppBar.tsx draws it before): in the page's
// colours as the sky and the theme change, and Open, leaving for the app,
// pauses the page's player, so the two don't play at once.
import { useEffect } from "react";
import { usePlayer } from "../player";
import { useTheme } from "../theme";
import { barColours, OPEN_APP_EVENT } from "./AppBar";

export function AppBarSync() {
  const { palette } = useTheme();
  const { state, send } = usePlayer();
  useEffect(() => {
    for (const [name, value] of Object.entries(barColours(palette))) document.documentElement.style.setProperty(name, value);
  }, [palette]);
  useEffect(() => {
    if (!state.playing) return;
    const pause = () => send({ type: "toggle", now: Date.now() });
    window.addEventListener(OPEN_APP_EVENT, pause);
    return () => window.removeEventListener(OPEN_APP_EVENT, pause);
  }, [state.playing, send]);
  return null;
}
