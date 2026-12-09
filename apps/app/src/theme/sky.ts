// The Sky theme: the page takes the colour of the sky from Fajr to Isha. The
// times come from the sun over the phone's time zone (zones.json, from the tz
// database's zone.tab), so nothing asks for a location.
import zones from "./zones.json";

/** A page's colours: the sky from the top (t) through the middle (m) and low (l) to the horizon (h), and the ink on it. */
export type Sky = { t: string; m: string; l: string; h: string; ink: string };

// The approved mocks' five skies (sky-day, sky-tuner).
export const SKIES = {
  fajr: { t: "#14183a", m: "#353a6c", l: "#6a5070", h: "#c98f8a", ink: "#f4efe7" },
  duha: { t: "#7fa7d1", m: "#b5cde3", l: "#e3eaec", h: "#eef1ef", ink: "#10151f" },
  asr: { t: "#93acc6", m: "#cfd5d3", l: "#e8dcc2", h: "#efe1c3", ink: "#1a1712" },
  maghrib: { t: "#28304f", m: "#5a4664", l: "#8a5452", h: "#e0915e", ink: "#fbf2e6" },
  isha: { t: "#05070f", m: "#0c1226", l: "#18203d", h: "#1c2546", ink: "#eceae6" },
} satisfies Record<string, Sky>;

/** The sky pages are rendered with ahead of time, before a browser knows its clock. */
export const STATIC_SKY = SKIES.duha;

export type Place = { lat: number; lon: number };

/** Where a time zone is, near enough for the sun. A zone the table lacks is put on its meridian. */
export function placeOf(zone: string | undefined, offsetMinutes: number): Place {
  const known: number[] | undefined = zone ? (zones as Record<string, number[]>)[zone] : undefined;
  return known ? { lat: known[0]!, lon: known[1]! } : { lat: 25, lon: offsetMinutes / 4 };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const rad = Math.PI / 180;

/** The prayer times that shape a day's sky, in epoch milliseconds. */
export type Day = { fajr: number; sunrise: number; dhuhr: number; asr: number; maghrib: number; isha: number };

/**
 * The date whose 00:00 UTC is `midnight`, at `place`, by the usual prayer-times
 * formulas: Fajr with the sun 18° below the horizon, Isha 17°, and Asr when a
 * shadow is its object's length longer than at noon. Where the sun never sinks
 * that far, Fajr and Isha are 90 minutes from sunrise and sunset.
 */
export function dayAt(midnight: number, { lat, lon }: Place): Day {
  const jd = midnight / DAY + 2440587.5 - lon / 360;
  /** The sun's declination and the equation of time, `hours` into the local solar day. */
  const sun = (hours: number) => {
    const d = jd + hours / 24 - 2451545;
    const g = (357.529 + 0.98560028 * d) * rad;
    const q = 280.459 + 0.98564736 * d;
    const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const e = (23.439 - 0.00000036 * d) * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / rad / 15;
    return { decl: Math.asin(Math.sin(e) * Math.sin(l)), eqt: q / 15 - wrap(ra, 24) };
  };
  /** Hours between noon and the sun `depression` degrees below the horizon (negative: above it), or null if it never gets there. */
  const span = (depression: number, hours: number) => {
    const { decl } = sun(hours);
    const cos = (-Math.sin(depression * rad) - Math.sin(decl) * Math.sin(lat * rad)) / (Math.cos(decl) * Math.cos(lat * rad));
    return Math.abs(cos) > 1 ? null : Math.acos(cos) / rad / 15;
  };
  const asr = () => {
    const { decl } = sun(15);
    return span(-Math.atan(1 / (1 + Math.tan(Math.abs(lat * rad - decl)))) / rad, 15);
  };
  const at = (hours: number) => midnight + (hours - lon / 15) * HOUR;

  const noon = wrap(12 - sun(12).eqt, 24);
  const rise = span(0.833, 6) ?? 6;
  const set = span(0.833, 18) ?? 6;
  const fajr = span(18, 5) ?? rise + 1.5;
  const isha = span(17, 19) ?? set + 1.5;
  return {
    fajr: at(noon - fajr),
    sunrise: at(noon - rise),
    dhuhr: at(noon),
    asr: at(noon + (asr() ?? set / 2)),
    maghrib: at(noon + set),
    isha: at(noon + isha),
  };
}

const wrap = (x: number, n: number) => ((x % n) + n) % n;

/** The day's skies at their times: night until Fajr, dawn up to sunrise, the morning, the afternoon from Asr, sunset, and night from Isha. */
function keyframes(day: Day): [number, Sky][] {
  return [
    [day.fajr, SKIES.isha],
    [day.sunrise - 15 * MINUTE, SKIES.fajr],
    [day.sunrise + 50 * MINUTE, SKIES.duha],
    [day.dhuhr, SKIES.duha],
    [day.asr, SKIES.asr],
    [day.maghrib - 40 * MINUTE, SKIES.asr],
    [day.maghrib + 5 * MINUTE, SKIES.maghrib],
    [day.isha, SKIES.isha],
  ];
}

/** The sky at `now` (epoch ms) on a phone whose clock is `offsetMinutes` ahead of UTC, at `place`. */
export function skyAt(now: number, offsetMinutes: number, place: Place): Sky {
  const local = new Date(now + offsetMinutes * MINUTE);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const frames = [-1, 0, 1].flatMap((d) => keyframes(dayAt(midnight + d * DAY, place)));
  const next = frames.findIndex(([t]) => t > now);
  const [t0, a] = frames[next - 1]!;
  const [t1, b] = frames[next]!;
  return blend(a, b, (now - t0) / (t1 - t0));
}

/** `a` turning into `b`. The ink is whichever of theirs reads better on the blended sky. */
export function blend(a: Sky, b: Sky, k: number): Sky {
  if (a === b) return a;
  const sky = { t: mix(a.t, b.t, k), m: mix(a.m, b.m, k), l: mix(a.l, b.l, k), h: mix(a.h, b.h, k) };
  const reads = (ink: string) => Math.min(contrast(ink, sky.t), contrast(ink, sky.m));
  return { ...sky, ink: reads(a.ink) >= reads(b.ink) ? a.ink : b.ink };
}

/**
 * A sheet rises in the horizon's colour, as in the mocks; at dawn and sunset the
 * horizon glows too bright for the light ink, so the sheet takes on the sky's
 * top until the ink reads on it.
 */
export function sheetOf(sky: Sky): string {
  for (let k = 0; k <= 1; k += 0.1) {
    const sheet = mix(sky.h, sky.t, k);
    if (contrast(sky.ink, sheet) >= 4.5) return sheet;
  }
  return sky.t;
}

/** A page's colours from its top to its foot, at `STOPS`. */
export const gradientOf = (sky: Sky) => [sky.t, sky.m, sky.l, sky.h] as const;

/** Where a page's colours sit, as fractions of its height: the top (t), the middle (m), low (l), and the horizon (h) at its foot. */
export const STOPS = [0, 0.5, 0.93, 1] as const;

/** The page's colour `y` of the way down it. */
export function colourAt(sky: Sky, y: number): string {
  const colours = gradientOf(sky);
  const i = STOPS.findIndex((stop) => stop >= y);
  if (i <= 0) return i === 0 ? sky.t : sky.h;
  return mix(colours[i - 1]!, colours[i]!, (y - STOPS[i - 1]!) / (STOPS[i]! - STOPS[i - 1]!));
}

/**
 * `ink`, or the least shift of it toward black or white that reads on each
 * ground at that ground's least contrast; null when none does. The theme's ink
 * is chosen for the top of the page; what sits low on it, over a horizon that
 * glows at dawn and sunset, takes this.
 */
export function inkOn(ink: string, grounds: readonly (readonly [ground: string, min: number])[]): string | null {
  for (let k = 0; k <= 1; k += 0.1) {
    for (const to of ["#000000", "#ffffff"]) {
      const shifted = mix(ink, to, k);
      if (grounds.every(([ground, min]) => contrast(shifted, ground) >= min)) return shifted;
    }
  }
  return null;
}

/** A colour's red, green and blue, 0 to 255. */
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function mix(a: string, b: string, k: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** WCAG's contrast ratio. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
