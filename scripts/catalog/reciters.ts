import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { REPO } from "./paths.ts";

/** catalog/reciters.json: the reciters the app offers, in the order it lists
 *  them, each with the mp3quran recording (`read`) its audio and timings come from. */
export const ReciterSource = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  read: z.number().int().positive(),
  name: z.object({ ar: z.string().min(1), en: z.string().min(1) }),
  style: z.enum(["murattal", "mujawwad"]),
});
export type ReciterSource = z.infer<typeof ReciterSource>;

export const RECITERS_FILE = join(REPO, "catalog", "reciters.json");

export function loadReciters(file = RECITERS_FILE): ReciterSource[] {
  const list = z.array(ReciterSource).parse(JSON.parse(readFileSync(file, "utf8")));
  for (const key of ["id", "read"] as const) {
    const seen = new Set<unknown>();
    for (const r of list) {
      if (seen.has(r[key])) throw new Error(`${file}: ${key} ${r[key]} is listed twice`);
      seen.add(r[key]);
    }
  }
  return list;
}

export const surahNumber = (surah: number) => String(surah).padStart(3, "0");
