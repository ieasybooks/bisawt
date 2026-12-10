// What screen readers get beyond each control's own label, role and state:
// where their focus goes, and what is said without moving it.
import { AccessibilityInfo, Platform, type HostInstance } from "react-native";
import type { Lang } from "../i18n";

const web = Platform.OS === "web";

/**
 * Moves a screen reader's focus to `target`, and on the web the keyboard's
 * too. TalkBack is told a finger came onto it: told it took the input focus,
 * it reads it out for that and again as its own focus gets there.
 */
export function focusOn(target: HostInstance | null | undefined) {
  if (!target) return;
  if (web) (target as unknown as HTMLElement).focus({ preventScroll: true });
  else AccessibilityInfo.sendAccessibilityEvent(target, Platform.OS === "android" ? "viewHoverEnter" : "focus");
}

let region: HTMLElement | null = null;

/**
 * Says `text` once, wherever the reader's focus is: what a tap did when
 * nothing in focus shows it. `now` cuts short what VoiceOver is saying.
 */
export function announce(text: string, now = false) {
  if (!web) return AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: !now });
  if (!region) {
    region = document.createElement("div");
    region.setAttribute("aria-live", "polite");
    Object.assign(region.style, { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" });
    document.body.appendChild(region);
  }
  // The same words are said again only if they come back after the region was emptied.
  const live = region;
  live.textContent = "";
  setTimeout(() => (live.textContent = text), 100);
}

/** A line's parts said as a list, the mocks' «·» between them read as a pause rather than a dot. */
export function spoken(lang: Lang, ...parts: (string | null | undefined | false)[]): string {
  const comma = lang === "ar" ? "، " : ", ";
  return parts.filter(Boolean).join(comma).replaceAll(" · ", comma);
}
