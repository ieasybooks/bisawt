// Which bytes the catalog names for a surah: the file its aligner timed, or what
// the recording puts in its place (recording.ts): a better copy of the same
// recording (replace.ts) or our re-encode of it (reencode.ts), with how the
// timings map onto them (sameRecording.ts).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { InPlace, Timed } from "./recording.ts";
import { reencoded } from "./reencode.ts";
import type { AyahTiming } from "./timings.ts";
import { mapTime, sameRecording, type Mapping } from "./sameRecording.ts";

export type Served = {
  path: string;
  data: Buffer;
  sha256: string;
  /** How the timed file's times map onto these bytes, and what was done to get them; null for the timed file itself. */
  copy: (Mapping & { how: string }) | null;
  problems: string[];
};

/** The bytes for a surah: the file its timings were made on, or what the recording puts in its place. */
export async function served(timed: Timed, inPlace: InPlace | null): Promise<Served> {
  const { file, data, sha256 } = timed;
  if (!inPlace) return { path: file, data, sha256, copy: null, problems: [] };
  const path = "copy" in inPlace ? inPlace.copy : await reencoded(file, sha256, inPlace.reencode);
  const how = "copy" in inPlace ? "replaced by a better copy" : "re-encoded";
  const copy = readFileSync(path);
  const copySha256 = createHash("sha256").update(copy).digest("hex");
  const match = await sameRecording(file, sha256, path, copySha256);
  return {
    path,
    data: copy,
    sha256: copySha256,
    copy: { offset: match.offset, drift: match.drift, how },
    problems: match.problems.map((p) => `${how}, but ${p}`),
  };
}

/** The aligner's timings of the file it timed, moved onto a copy. A copy may begin a moment into the first breath of the
 *  original (archive.org's Abdul Basit, 100 ms in), and what is before its start is at its start. */
export const movedTimings = (entries: AyahTiming[], mapping: Mapping): AyahTiming[] =>
  entries.map(([ayah, start, end]) => [ayah, Math.max(0, mapTime(start, mapping)), Math.max(0, mapTime(end, mapping))]);
