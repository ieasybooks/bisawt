// mp3quran.net's v4 API and its timing release: the recitations, where their
// audio is, and when each ayah starts in it. Every answer is kept under
// ~/.cache/bisawt/mp3quran, so a rerun asks again only for what it lacks;
// delete that folder to fetch everything afresh.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { retry } from "./download.ts";
import { CACHE, surahNumber } from "./paths.ts";
import type { AyahTiming, Timeline } from "./timings.ts";

const API = "https://api.mp3quran.net/v4";
/** The timings the catalog is built from. A release never changes; mp3quran
 *  publishes a correction as a new one, so moving to it is a reviewed rebuild. */
export const RELEASE = "2026.10.8";
const TIMINGS = `https://cdn.mp3quran.net/timings/${RELEASE}`;

/** A recording on mp3quran (`/v4/recitations`), known by its code, such as `maher-muaiqly/r3`. */
export type Recitation = {
  id: number;
  code: string;
  reciter: { name: string };
  riwayahs: { code: string }[];
  style: string;
  coverage: { surahs: number[] };
  audio: { base: string; files: { original: string } };
};

/** A surah in the release: the file it was timed on, its playing time in
 *  milliseconds as mp3quran decoded it, and its ayat, in the order recited. */
export type TimedSurah = {
  word_timings: {
    audio: { sha256: string; bytes: number };
    duration_ms: string;
    /** By ayah and word, each time the word is heard: [start, end, occurrence]. */
    ayahs: Record<string, Record<string, [start: number, end: number, occurrence: number][]>>;
  };
  ayah_timings: { ayahs: AyahTiming[] };
};

type Manifest = { files: { recitation_id: number; surah: number; status: string; gate_reason: string | null }[] };

async function cached<T>(name: string, url: string): Promise<T> {
  const file = join(CACHE, "mp3quran", name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;
  return retry(url, async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    const value = JSON.parse(text) as T;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return value;
  });
}

/** The recitations with ayah timings, their names in `locale`. */
export const recitations = async (locale: "ar" | "en") =>
  (await cached<{ data: Recitation[] }>(`recitations-${locale}.json`, `${API}/recitations?all=true&has=ayah_timings&locale=${locale}`))
    .data;

export const isHafs = (r: Recitation) => r.riwayahs.length === 1 && r.riwayahs[0]!.code === "hafs_an_asim";

/** The recording `code` names among the timed ones, or why it can't be in the catalog: mp3quran doesn't time it, or
 *  it isn't Hafs. */
export function timedHafs(code: string | undefined, timed: Recitation[]): Recitation | string {
  const recitation = timed.find((r) => r.code === code);
  if (!recitation) return `mp3quran has no timings for ${code}`;
  if (!isHafs(recitation))
    return `${recitation.code} is ${recitation.riwayahs.map((r) => r.code).join(", ") || "of no stated riwayah"}, not Hafs`;
  return recitation;
}

/** Where mp3quran serves a recording's files, which its v4 addresses redirect to. */
export const cdnFolder = (code: string) => `https://cdn.mp3quran.net/audio/${code}/`;
export const cdnUrl = (code: string, surah: number) => `${cdnFolder(code)}${surahNumber(surah)}.mp3`;

export const audioUrl = (r: Recitation, surah: number) => r.audio.base + r.audio.files.original.replace("{surah:03d}", surahNumber(surah));

/** What the release says of each of a recitation's surahs: "accepted", or why it turned it away. */
export async function verdicts(id: number): Promise<Map<number, string>> {
  const { files } = await cached<Manifest>(`${RELEASE}/manifest.json`, `${TIMINGS}/manifest.json`);
  return new Map(
    files.filter((f) => f.recitation_id === id).map((f) => [f.surah, f.status === "accepted" ? f.status : `${f.status}: ${f.gate_reason}`]),
  );
}

/** A recitation's timings in the release, by surah: one file of 2 to 3 MB. */
export const releaseTimings = async (id: number) =>
  (await cached<{ surahs: Record<string, TimedSurah> }>(`${RELEASE}/${id}.json`, `${TIMINGS}/recitations/${id}.json`)).surahs;

/** Stops the build unless the release accepted the timings of every one of
 *  these surahs: the ones it turned away may be wrong. */
export function requireAccepted(code: string, verdicts: Map<number, string>, surahs: number[]): void {
  const lacking = surahs.filter((s) => verdicts.get(s) !== "accepted").map((s) => `${s} (${verdicts.get(s) ?? "not timed"})`);
  if (lacking.length) throw new Error(`${code}: release ${RELEASE} doesn't accept the timings of surahs ${lacking.join(", ")}`);
}

/** A surah's timings, only if the release timed this very file. A file
 *  mp3quran has replaced since would put every start in the wrong place, so
 *  any other file stops the build. */
export function timingsOn(code: string, surah: number, sha256: string, timed: TimedSurah | undefined): Timeline {
  if (!timed) throw new Error(`${code}: release ${RELEASE} has no timings for surah ${surah}`);
  const expected = timed.word_timings.audio.sha256;
  if (sha256 !== expected)
    throw new Error(
      `${code}: surah ${surah}'s file has sha256 ${sha256}, but release ${RELEASE} timed ${expected}. Delete the file to download it again; if it still differs, mp3quran has replaced it, and its timings no longer fit.`,
    );
  const entries = timed.ayah_timings.ayahs;
  // The basmala isn't timed by word.
  return { entries, words: entries.map(([ayah]) => (ayah ? wordsOf(timed, ayah) : null)) };
}

/** Every time mp3quran heard a word of this ayah, wherever it is: its word timings find an ayah's words again where
 *  the reciter goes back to it. */
const wordsOf = (timed: TimedSurah, ayah: number): [number, number][] =>
  Object.values(timed.word_timings.ayahs[String(ayah)] ?? {}).flatMap((times) =>
    times.map(([start, end]): [number, number] => [start, end]),
  );
