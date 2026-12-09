// The catalog: every reciter's audio for each surah, with when each ayah starts
// in it. scripts/catalog/build.ts makes it (docs/catalog.md); the app ships a
// copy (catalog.json beside this folder) and refreshes it from our storage.
import { z } from "zod";
import surahs from "./surahs.json";

export type Surah = { ar: string; en: string; ayat: number };

/** The 114 surahs in order, with their Arabic and English names and how many ayat each has. */
export const SURAHS: readonly Surah[] = surahs;

const AL_FATIHAH = 1;
const AT_TAWBAH = 9;

/** Whether a surah has a basmala before ayah 1: all but Al-Fatihah, where the basmala is ayah 1, and At-Tawbah, which has none. */
export const hasBasmala = (surah: number) => surah !== AL_FATIHAH && surah !== AT_TAWBAH;

export const SurahAudio = z.object({
  /** The file's key under the audio address: <reciter>/<surah>.<hash>.mp3, which never takes other bytes. */
  file: z.string(),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Playing time, in milliseconds, as are the times below. */
  duration: z.number().int().positive(),
  /** When the basmala starts; it ends where ayah 1 starts. Null where the surah has none
   *  (hasBasmala) and where the reciter doesn't say it. */
  basmala: z.number().int().nonnegative().nullable(),
  /** When each ayah starts: ayat[0] is ayah 1. */
  ayat: z.array(z.number().int().nonnegative()),
});
export type SurahAudio = z.infer<typeof SurahAudio>;

/** When a recording's basmala and ayat start: what the player and the ayat page follow. */
export type Timing = Pick<SurahAudio, "basmala" | "ayat">;

/** A reciter as the app lists him, in catalog/reciters.json and in the catalog. */
export const ReciterInfo = z.object({
  /** Also the reciter's part of web addresses: /en/alafasy/al-kahf/10. */
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.object({ ar: z.string().min(1), en: z.string().min(1) }),
  style: z.enum(["murattal", "mujawwad"]),
});
export type ReciterInfo = z.infer<typeof ReciterInfo>;

export const Reciter = ReciterInfo.extend({
  /** surahs[0] is Al-Fatihah. */
  surahs: z.array(SurahAudio).length(SURAHS.length),
}).superRefine((reciter, ctx) => {
  reciter.surahs.forEach((audio, i) => {
    const problem = timingProblem(audio, i + 1);
    if (problem) ctx.addIssue({ code: "custom", path: ["surahs", i], message: problem });
  });
});
export type Reciter = z.infer<typeof Reciter>;

export type Catalog = { reciters: Reciter[] };

function timingProblem(audio: SurahAudio, surah: number): string | null {
  const { ayat: starts, basmala, duration } = audio;
  const ayat = SURAHS[surah - 1]!.ayat;
  if (starts.length !== ayat) return `${starts.length} ayah starts for ${ayat} ayat`;
  if (starts.some((at, i) => i > 0 && at <= starts[i - 1]!)) return "ayah starts out of order";
  if (basmala !== null && !hasBasmala(surah)) return "a basmala where the surah has none";
  if (basmala !== null && basmala >= starts[0]!) return "basmala after ayah 1";
  if (starts[ayat - 1]! >= duration) return "an ayah starts after the end";
  return null;
}

/** Reads a catalog as downloaded. A reciter whose entry is broken is left out
 *  rather than failing the rest; a file that isn't a catalog at all, or has no
 *  reciter left to play, throws. */
export function parseCatalog(json: unknown): Catalog {
  const { reciters } = z.object({ reciters: z.array(z.unknown()) }).parse(json);
  const playable = reciters.flatMap((r) => Reciter.safeParse(r).data ?? []);
  if (!playable.length) throw new Error("no reciter in the catalog can play");
  return { reciters: playable };
}

/** What is being recited at `ms`: an ayah's number, 0 for the basmala, or null
 *  before either, where a reciter may say the isti'adha. */
export function ayahAt(timing: Timing, ms: number): number | null {
  const { ayat, basmala } = timing;
  if (ms < ayat[0]!) return basmala !== null && ms >= basmala ? 0 : null;
  let low = 0;
  let high = ayat.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (ayat[mid]! <= ms) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}
