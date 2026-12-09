// The three themes. They change colours only, never the layout: Sky follows
// the sky through the day (sky.ts), Dark and Light are flat versions of it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCalendars } from "expo-localization";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { placeOf, sheetOf, skyAt, STATIC_SKY, type Sky } from "./sky";

export type ThemeName = "sky" | "dark" | "light";
export const THEMES: readonly ThemeName[] = ["sky", "dark", "light"];

export type Palette = Sky & {
  /** A sheet's ground, rising from the bottom of the page. */
  sheet: string;
  /** What dims the page under a sheet. */
  scrim: string;
  /** The ring's track and quiet outlines. */
  line: string;
  /** A chip's ground. */
  fill: string;
  /** Separators between rows. */
  sep: string;
  /** Whether the ink is light, for the status bar. */
  dark: boolean;
};

/** Text has three roles: the ink itself, and two quieter steps of it (as opacities) for what sits under a name or heads a list. */
export const SECONDARY = 0.7;
export const MUTED = 0.55;

export const DARK: Sky = { t: "#0b0f17", m: "#0c111a", l: "#0f141f", h: "#111723", ink: "#eceae6" };
export const LIGHT: Sky = { t: "#f5f6f7", m: "#f5f6f7", l: "#f5f6f7", h: "#f5f6f7", ink: "#10151f" };

export function alpha(hex: string, a: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function palette(theme: ThemeName, sky: Sky): Palette {
  const colours = theme === "dark" ? DARK : theme === "light" ? LIGHT : sky;
  const dark = parseInt(colours.ink.slice(1, 3), 16) > 128;
  const sheet = theme === "dark" ? "#171e2b" : theme === "light" ? "#ffffff" : sheetOf(colours);
  const scrim = dark ? "rgba(0, 0, 0, 0.5)" : theme === "light" ? "rgba(10, 14, 22, 0.25)" : "rgba(10, 14, 22, 0.3)";
  const ink = colours.ink;
  return { ...colours, sheet, scrim, line: lineOf(ink), fill: alpha(ink, 0.08), sep: alpha(ink, 0.11), dark };
}

/** The ring's track and quiet outlines in `ink`. */
export const lineOf = (ink: string) => alpha(ink, 0.19);

const KEY = "bisawt.theme";
const MINUTE = 60_000;

type ThemeValue = { theme: ThemeName; palette: Palette; setTheme(theme: ThemeName): void };
const Ctx = createContext<ThemeValue | null>(null);

const web = Platform.OS === "web";

function skyNow(): Sky {
  const offset = -new Date().getTimezoneOffset();
  return skyAt(Date.now(), offset, placeOf(getCalendars()[0]?.timeZone ?? undefined, offset));
}

/** The sky now, updated each minute and whenever the app comes back. */
function useSky(): Sky {
  // The web's pages are rendered ahead of time with no clock; the browser works it out as it starts.
  const [sky, setSky] = useState<Sky>(() => (web ? STATIC_SKY : skyNow()));
  useEffect(() => {
    setSky(skyNow());
    const timer = setInterval(() => setSky(skyNow()), MINUTE);
    const coming = AppState.addEventListener("change", (state) => state === "active" && setSky(skyNow()));
    return () => {
      clearInterval(timer);
      coming.remove();
    };
  }, []);
  return sky;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The phones wait for the saved theme, as they wait for the fonts, so their first frame is in it; the
  // web's pages are rendered ahead of time in Sky.
  const [theme, setStored] = useState<ThemeName | null>(web ? "sky" : null);
  const sky = useSky();
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((saved) => setStored(THEMES.includes(saved as ThemeName) ? (saved as ThemeName) : "sky"))
      .catch(() => setStored("sky"));
  }, []);
  const value = useMemo<ThemeValue | null>(
    () =>
      theme && {
        theme,
        palette: palette(theme, sky),
        setTheme(next) {
          setStored(next);
          AsyncStorage.setItem(KEY, next).catch(() => {});
        },
      },
    [theme, sky],
  );
  return value && <Ctx value={value}>{children}</Ctx>;
}

/** How every screen of a stack shows: on the page's own sky, with the status bar in its ink. */
export function useScreenOptions() {
  const { palette } = useTheme();
  return {
    headerShown: false,
    contentStyle: { backgroundColor: "transparent" },
    statusBarStyle: palette.dark ? "light" : "dark",
  } as const;
}

export function useTheme(): ThemeValue {
  const value = use(Ctx);
  if (!value) throw new Error("useTheme outside ThemeProvider");
  return value;
}
