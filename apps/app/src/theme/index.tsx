// The three themes. They change colours only, never the layout: Sky follows
// the sky through the day (sky.ts), Dark and Light are flat versions of it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCalendars } from "expo-localization";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { showIcon } from "../player/icon";
import { placeOf, rgb, sheetOf, skyAt, STATIC_SKY, type Sky } from "./sky";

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

/** Dark and Light: flat grounds, each with its own sheet and scrim. */
export const FLAT: Record<Exclude<ThemeName, "sky">, { ground: Sky; sheet: string; scrim: string }> = {
  dark: {
    ground: { t: "#0b0f17", m: "#0c111a", l: "#0f141f", h: "#111723", ink: "#eceae6" },
    sheet: "#171e2b",
    scrim: "rgba(0, 0, 0, 0.5)",
  },
  light: {
    ground: { t: "#f5f6f7", m: "#f5f6f7", l: "#f5f6f7", h: "#f5f6f7", ink: "#10151f" },
    sheet: "#ffffff",
    scrim: "rgba(10, 14, 22, 0.25)",
  },
};

export function alpha(hex: string, a: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function palette(theme: ThemeName, sky: Sky): Palette {
  const flat = theme === "sky" ? undefined : FLAT[theme];
  const colours = flat?.ground ?? sky;
  const ink = colours.ink;
  const dark = rgb(ink)[0] > 128;
  const sheet = flat?.sheet ?? sheetOf(colours);
  const scrim = flat?.scrim ?? (dark ? "rgba(0, 0, 0, 0.5)" : "rgba(10, 14, 22, 0.3)");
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
  // On iOS the home screen shows the theme's icon: on a pick, and once as the app starts in case they disagree, as
  // after a restore. The phone changes it only if it shows another.
  useEffect(() => {
    if (theme) showIcon(theme);
  }, [theme]);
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
