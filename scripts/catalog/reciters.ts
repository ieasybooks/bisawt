import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ReciterInfo, SURAHS } from "@bisawt/catalog";
import { z } from "zod";
import { REPO } from "./paths.ts";

const Surah = z.coerce.number().int().min(1).max(SURAHS.length);
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** catalog/reciters.json: the reciters the app offers, in the order it lists
 *  them, each with the mp3quran recitation its audio and timings come from, by
 *  its code (`maher-muaiqly/r3`). Where mp3quran's file for a surah is below
 *  the floor, `replace` names a better copy of the same recording, by an
 *  address with `{surah:03d}` in it and each file's sha256 (replace.ts); where
 *  only its encoding is at fault, `reencode` lists the surahs, or `true` for
 *  all, to re-encode to a constant bitrate (reencode.ts). */
export const ReciterSource = ReciterInfo.extend({
  recitation: z.string().regex(/^[a-z0-9-]+\/r\d+$/),
  replace: z.object({ from: z.string().url().includes("{surah:03d}"), sha256: z.record(z.string(), Sha256) }).optional(),
  reencode: z.union([z.literal(true), z.array(Surah)]).optional(),
});
export type ReciterSource = z.infer<typeof ReciterSource>;

export const RECITERS_FILE = join(REPO, "catalog", "reciters.json");

export function loadReciters(): ReciterSource[] {
  const list = z.array(ReciterSource).parse(JSON.parse(readFileSync(RECITERS_FILE, "utf8")));
  for (const key of ["id", "recitation"] as const) {
    const seen = new Set<unknown>();
    for (const r of list) {
      if (seen.has(r[key])) throw new Error(`${RECITERS_FILE}: ${key} ${r[key]} is listed twice`);
      seen.add(r[key]);
    }
  }
  return list;
}
