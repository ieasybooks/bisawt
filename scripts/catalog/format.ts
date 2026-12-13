// How the reports and the problems they list write shares, times and surahs.
import { SURAHS } from "@bisawt/catalog";

/** A share as a percentage, to a tenth; n/a where there is nothing to share it of. */
export const percent = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "n/a");

/** A share to a hundredth under 1%, where a tenth would hide the mark it is held to (0.37% of starts). */
export const finePercent = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1)}%`;

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** A time into a file: 1:02:03.4, or 2:03.4 under an hour. */
export function clock(ms: number): string {
  const s = ms / 1000;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = (s % 60).toFixed(1).padStart(4, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

/** `112 Al-Ikhlas`. */
export const surahName = (surah: number) => `${surah} ${SURAHS[surah - 1]!.en}`;

/** `112:4 Al-Ikhlas`. */
export const ayahName = (surah: number, ayah: number) => `${surah}:${ayah} ${SURAHS[surah - 1]!.en}`;
