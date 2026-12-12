// What screen readers get beyond each control's own label, role and state:
// where their focus goes, what is said without moving it, and whether one is on.
import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, type HostInstance } from "react-native";
import type { Lang } from "../i18n";

const web = Platform.OS === "web";

/** A heading's level on the web, where a page's title heads its sections; the phones have one kind of heading. */
export const headingLevel = (n: number) => (web ? { "aria-level": n } : {});

/** Whether VoiceOver or TalkBack is on. Never on the web, where a page can't tell. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (web) return;
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => live && setOn(enabled));
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setOn);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return on;
}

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

/** The web's live region, outside the app's views; made as the page loads, as one added just before it speaks can miss its first words. */
function liveRegion(): HTMLElement {
  if (!region) {
    region = document.createElement("div");
    region.setAttribute("aria-live", "polite");
    Object.assign(region.style, { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" });
    document.body.appendChild(region);
  }
  return region;
}
if (web && typeof document !== "undefined" && document.body) liveRegion();

/**
 * Says `text` once, wherever the reader's focus is: what a tap did when
 * nothing in focus shows it. `now` cuts short what VoiceOver is saying.
 */
export function announce(text: string, now = false) {
  if (!web) return AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: !now });
  // The same words are said again only if they come back after the region was emptied.
  const live = liveRegion();
  live.textContent = "";
  setTimeout(() => (live.textContent = text), 100);
}

/** A line's parts said as a list, the mocks' «·» between them read as a pause rather than a dot. */
export function spoken(lang: Lang, ...parts: (string | null | undefined | false)[]): string {
  const comma = lang === "ar" ? "، " : ", ";
  return parts.filter(Boolean).join(comma).replaceAll(" · ", comma);
}

/**
 * Hides a view and all in it from screen readers while `on`, and on the web from the keyboard and the mouse too,
 * which `inert` does: the page under a sheet, a sheet as it falls, the top bar faded out, the dial under the ayat.
 * Props for the view.
 */
export const hidden = (on: boolean): object => ({ "aria-hidden": on, ...(web ? { inert: on } : {}) });

/**
 * Marks the chosen one of a set: the theme, the reciter, the ayah being
 * recited. Selected on the phones; current on the web, where a button can't
 * be selected.
 */
export const chosen = (on: boolean): object => (web ? { "aria-current": on } : { "aria-selected": on });
