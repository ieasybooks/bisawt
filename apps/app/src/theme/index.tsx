// The three themes. They change colours only, never the layout: Sky follows
// the sky through the day (sky.ts), Dark and Light are flat versions of it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCalendars } from "expo-localization";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { SKIES, mix, placeOf, sheetOf, skyAt, type Sky } from "./sky";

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

const DARK: Sky = { t: "#0b0f17", m: "#0c111a", l: "#0f141f", h: "#111723", ink: "#eceae6" };
const LIGHT: Sky = { t: "#f5f6f7", m: "#f5f6f7", l: "#f5f6f7", h: "#f5f6f7", ink: "#10151f" };

/** `hex` at `alpha` opacity. */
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
  return { ...colours, sheet, scrim, line: alpha(ink, 0.19), fill: alpha(ink, 0.08), sep: alpha(ink, 0.11), dark };
}

/** The page's colour `at` (0 at the top, 1 at the bottom) of its gradient: Page's stops. */
export function colourAt(palette: Palette, at: number): string {
  const stops: [number, string][] = [
    [0, palette.t],
    [0.5, palette.m],
    [0.93, palette.l],
    [1, palette.h],
  ];
  const i = Math.max(
    1,
    stops.findIndex(([f]) => f >= Math.min(1, at)),
  );
  const [f0, c0] = stops[i - 1]!;
  const [f1, c1] = stops[i]!;
  return mix(c0, c1, Math.min(1, Math.max(0, (at - f0) / (f1 - f0))));
}

const KEY = "bisawt.theme";
const MINUTE = 60_000;

type ThemeValue = { theme: ThemeName; palette: Palette; setTheme(theme: ThemeName): void };
const Ctx = createContext<ThemeValue | null>(null);

/** The sky now, updated each minute and whenever the app comes back. */
function useSky(): Sky {
  const read = () => {
    const offset = -new Date().getTimezoneOffset();
    return skyAt(Date.now(), offset, placeOf(getCalendars()[0]?.timeZone ?? undefined, offset));
  };
  // The pages are rendered ahead of time with no clock; the browser works it out as it starts.
  const [sky, setSky] = useState<Sky>(SKIES.duha);
  useEffect(() => {
    setSky(read());
    const timer = setInterval(() => setSky(read()), MINUTE);
    const coming = AppState.addEventListener("change", (state) => state === "active" && setSky(read()));
    return () => {
      clearInterval(timer);
      coming.remove();
    };
  }, []);
  return sky;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setStored] = useState<ThemeName>("sky");
  const sky = useSky();
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((saved) => THEMES.includes(saved as ThemeName) && setStored(saved as ThemeName))
      .catch(() => {});
  }, []);
  const value = useMemo<ThemeValue>(
    () => ({
      theme,
      palette: palette(theme, sky),
      setTheme(next) {
        setStored(next);
        AsyncStorage.setItem(KEY, next).catch(() => {});
      },
    }),
    [theme, sky],
  );
  return <Ctx value={value}>{children}</Ctx>;
}

export function useTheme(): ThemeValue {
  const value = use(Ctx);
  if (!value) throw new Error("useTheme outside ThemeProvider");
  return value;
}
