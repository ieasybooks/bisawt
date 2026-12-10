// The catalog: every reciter's audio for each surah, with when each ayah starts
// in it. scripts/catalog/build.ts makes it (docs/catalog.md); the app ships a
// copy (catalog.json beside this folder) and refreshes it from our storage.
import { z } from "zod";
import surahs from "./surahs.json";

// Zod compiles its object checks with new Function where it can, which it finds out by trying one. The site's
// Content-Security-Policy forbids that, so the try reports a violation on every page; the catalog's few objects
// need no compiling (its 400,000 times are checked by hand, below).
z.config({ jitless: true });

export type Surah = { ar: string; en: string; ayat: number };

/** The 114 surahs in order, with their Arabic and English names and how many ayat each has. */
export const SURAHS: readonly Surah[] = surahs;

const AL_FATIHAH = 1;
const AT_TAWBAH = 9;

/** Whether a surah has a basmala before ayah 1: all but Al-Fatihah, where the basmala is ayah 1, and At-Tawbah, which has none. */
export const hasBasmala = (surah: number) => surah !== AL_FATIHAH && surah !== AT_TAWBAH;

/** A surah's audio in the catalog: its file, and when its basmala and ayat are recited in it. */
export type SurahAudio = {
  /** The file's key under the audio address: <reciter>/<surah>.<hash>.mp3, which never takes other bytes. */
  file: string;
  bytes: number;
  sha256: string;
  /** Playing time, in milliseconds, as are the times below. */
  duration: number;
  /** When the basmala starts; it ends where ayah 1 starts. Null where the surah has none
   *  (hasBasmala) and where the reciter doesn't say it. */
  basmala: number | null;
  /** When each ayah is first recited: ayat[0] is ayah 1. */
  ayat: number[];
  /** Each time the reciter recites an ayah again, as an imam does in prayer: [ayah, start], in time order. Absent
   *  where he never does. */
  again?: [ayah: number, start: number][];
};

/** Times are whole milliseconds from the start of the file. */
const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
const isPass = (pass: unknown) => Array.isArray(pass) && pass.length === 2 && Number.isSafeInteger(pass[0]) && isTime(pass[1]);
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * What keeps `value` from being a surah's audio, if anything. Checked by hand rather than by a zod schema: a catalog
 * holds some 6,000 of these and 400,000 times, and the app reads it as it opens. With zod checking each field, and
 * each time on its own, reading 46 reciters took 0.6 s on a phone-like engine (Node without its JIT); by hand, 54
 * take under 0.05 s.
 */
function shapeProblem(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return "not a surah's audio";
  const audio = value as Record<string, unknown>;
  if (typeof audio.file !== "string") return "no file";
  if (!isCount(audio.bytes)) return "bytes isn't a positive whole number";
  if (typeof audio.sha256 !== "string" || !SHA256.test(audio.sha256)) return "sha256 isn't 64 hexadecimal digits";
  if (!isCount(audio.duration)) return "duration isn't a positive whole number";
  if (audio.basmala !== null && !isTime(audio.basmala)) return "basmala isn't a time or null";
  if (!Array.isArray(audio.ayat) || !audio.ayat.every(isTime)) return "ayat isn't a list of times";
  if (audio.again !== undefined && !(Array.isArray(audio.again) && audio.again.every(isPass)))
    return "again isn't a list of [ayah, start] pairs";
  return null;
}

/** When a recording's basmala and ayat start: what the player and the ayat page follow. */
export type Timing = Pick<SurahAudio, "basmala" | "ayat" | "again">;

/** A stretch of a recitation: an ayah (0 for the basmala) from `start` until the next pass starts, or the file ends. */
export type Pass = { ayah: number; start: number };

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
  surahs: z.array(z.unknown()).length(SURAHS.length),
})
  .superRefine((reciter, ctx) => {
    reciter.surahs.forEach((audio, i) => {
      const problem = shapeProblem(audio) ?? timingProblem(audio as SurahAudio, i + 1);
      if (problem) ctx.addIssue({ code: "custom", path: ["surahs", i], message: problem });
    });
  })
  .transform((reciter) => reciter as ReciterInfo & { surahs: SurahAudio[] });
export type Reciter = z.infer<typeof Reciter>;

export type Catalog = { reciters: Reciter[] };

function timingProblem(audio: SurahAudio, surah: number): string | null {
  const { ayat: starts, basmala, duration, again = [] } = audio;
  const ayat = SURAHS[surah - 1]!.ayat;
  if (starts.length !== ayat) return `${starts.length} ayah starts for ${ayat} ayat`;
  if (starts.some((at, i) => i > 0 && at <= starts[i - 1]!)) return "ayah starts out of order";
  if (basmala !== null && !hasBasmala(surah)) return "a basmala where the surah has none";
  if (basmala !== null && basmala >= starts[0]!) return "basmala after ayah 1";
  if (starts[ayat - 1]! >= duration) return "an ayah starts after the end";
  for (const [i, [ayah, at]] of again.entries()) {
    if (!(ayah >= 1 && ayah <= ayat)) return `a later pass of ayah ${ayah}, which the surah doesn't have`;
    if (at <= starts[ayah - 1]!) return `a later pass of ayah ${ayah} before its first`;
    if (i > 0 && at <= again[i - 1]![1]) return "later passes out of order";
    if (starts.includes(at)) return "a later pass that starts with another ayah";
    if (at >= duration) return "a later pass after the end";
  }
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

/** The recitation in time order: the basmala, each ayah's first recitation and every later pass. */
export function passes(timing: Timing): Pass[] {
  const { ayat, basmala, again = [] } = timing;
  const all: Pass[] = basmala === null ? [] : [{ ayah: 0, start: basmala }];
  let next = 0;
  ayat.forEach((start, i) => {
    for (; next < again.length && again[next]![1] < start; next++) all.push({ ayah: again[next]![0], start: again[next]![1] });
    all.push({ ayah: i + 1, start });
  });
  for (; next < again.length; next++) all.push({ ayah: again[next]![0], start: again[next]![1] });
  return all;
}

/** What is being recited at `ms`: an ayah's number, 0 for the basmala, or null
 *  before either, where a reciter may say the isti'adha. A later pass counts from
 *  its start, as an ayah's first does. */
export function ayahAt(timing: Timing, ms: number): number | null {
  const { ayat, basmala, again = [] } = timing;
  if (ms < ayat[0]!) return basmala !== null && ms >= basmala ? 0 : null;
  const first = lastAtOrBefore(ayat, ms, (at) => at);
  const later = lastAtOrBefore(again, ms, ([, at]) => at);
  return later >= 0 && again[later]![1] > ayat[first]! ? again[later]![0] : first + 1;
}

/** The index of the last of `list`, in time order, to start at or before `ms`; -1 if none does. */
function lastAtOrBefore<T>(list: readonly T[], ms: number, start: (item: T) => number): number {
  let low = -1;
  let high = list.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (start(list[mid]!) <= ms) low = mid;
    else high = mid - 1;
  }
  return low;
}
