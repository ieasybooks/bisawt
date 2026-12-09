// The launch screen stays until the first page is on screen, then fades into
// it. Until then the app has its fonts and saved theme to wait for, with
// nothing to show.
import * as SplashScreen from "expo-splash-screen";

void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 300, fade: true });

let launched = false;

/**
 * The first page is laid out: the launch screen fades into it two frames on.
 * The layout comes before the phone has drawn the page, and fading at once let
 * a blank screen show through.
 */
export function pageLaidOut() {
  if (launched) return;
  launched = true;
  requestAnimationFrame(() => requestAnimationFrame(() => void SplashScreen.hideAsync().catch(() => {})));
}
