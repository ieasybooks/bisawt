// Which bytes the catalog names for a surah: mp3quran's file as it was timed,
// a better copy of the same recording (replace.ts), or our re-encode of it
// (reencode.ts), with how mp3quran's timings map onto them (sameRecording.ts).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CACHE } from "./paths.ts";
import { floorProblems, scanMp3 } from "./mp3.ts";
import type { ReciterSource } from "./reciters.ts";
import { reencoded, reencoding, type Encoding } from "./reencode.ts";
import { replacement } from "./replace.ts";
import type { Words } from "./lostPlace.ts";
import type { AyahTiming } from "./mp3quran.ts";
import { compare, ENDS, mapTime, SAME, unshared, type Mapping } from "./sameRecording.ts";

/** A surah's audio as it was timed, and its timings, ayah 0 the basmala, in ms from the start of that audio, with the
 *  words the aligner heard in each entry, null where it times none (lostPlace.ts). */
export type Timed = { file: string; data: Buffer; sha256: string; entries: AyahTiming[]; words: (Words | null)[] };

export type Served = {
  path: string;
  data: Buffer;
  sha256: string;
  /** How mp3quran's times map onto these bytes, and what was done to get them; null for mp3quran's own file. */
  copy: (Mapping & { how: string }) | null;
  problems: string[];
};

/** The bytes for a surah, from the file its timings were made on. `encodeAs` re-encodes it whatever it is, as QUA's
 *  sources are (quaSource.ts), but an MP3 below the floor: a re-encode mends an encoding, never what a file lacks, so
 *  that one is served as it is, and its own checks turn it away. */
export async function served(source: ReciterSource, surah: number, timed: Timed, encodeAs?: Partial<Encoding>): Promise<Served> {
  const { file, data, sha256 } = timed;
  const listed = source.reencode === true || source.reencode?.includes(surah);
  const scan = file.endsWith(".mp3") ? scanMp3(data) : null;
  const belowFloor = scan !== null && floorProblems(scan).length > 0;
  const reencode = belowFloor ? null : (encodeAs ?? (listed && scan ? reencoding(scan) : null));
  const replaced = await replacement(source, surah);
  const path = replaced ?? (reencode ? await reencoded(file, sha256, { channels: channelsOf(file), ...reencode } as Encoding) : null);
  if (!path) return { path: file, data, sha256, copy: null, problems: [] };
  const how = replaced ? "replaced by a better copy" : "re-encoded";
  const copy = readFileSync(path);
  const copySha256 = createHash("sha256").update(copy).digest("hex");
  const match = await matched(file, sha256, path, copySha256);
  return {
    path,
    data: copy,
    sha256: copySha256,
    copy: { offset: match.offset, drift: match.drift, how },
    problems: match.problems.map((p) => `${how}, but ${p}`),
  };
}

/** sameRecording.ts's verdict on two files: the line one maps onto the other, and its ends. It decodes both whole,
 *  minutes for a long surah, so each is kept by the two checksums and its own marks: a new mark for the ends leaves
 *  the lines measured before. */
async function matched(
  original: string,
  originalSha256: string,
  copy: string,
  copySha256: string,
): Promise<Awaited<ReturnType<typeof compare>>> {
  const marks = (of: object) => createHash("sha256").update(JSON.stringify(of)).digest("hex").slice(0, 8);
  const line = await kept(`${originalSha256}.${copySha256}.${marks(SAME)}.json`, () => compare(original, copy));
  const ends = await kept(`${originalSha256}.${copySha256}.ends.${marks(ENDS)}.json`, () => unshared(original, copy, line));
  return { ...line, problems: [...line.problems, ...ends] };
}

async function kept<T>(name: string, make: () => Promise<T>): Promise<T> {
  const file = join(CACHE, "matches", name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const made = await make();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(made));
  return made;
}

/** How many channels a file's audio has, by ffprobe, at most two. */
function channelsOf(file: string): 1 | 2 {
  const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", file]);
  return Number(out.stdout.toString().trim()) === 1 ? 1 : 2;
}

/** mp3quran's timings for the file it timed, moved onto a copy. A copy may begin a moment into the first breath of the
 *  original (archive.org's Abdul Basit, 100 ms in), and what is before its start is at its start. */
export const movedTimings = (entries: AyahTiming[], mapping: Mapping): AyahTiming[] =>
  entries.map(([ayah, start, end]) => [ayah, Math.max(0, mapTime(start, mapping)), Math.max(0, mapTime(end, mapping))]);
