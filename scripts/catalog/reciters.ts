import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ReciterInfo } from "@bisawt/catalog";
import { z } from "zod";
import { REPO } from "./paths.ts";

/** catalog/reciters.json: the reciters the app offers, in the order it lists
 *  them, each with the mp3quran recitation its audio and timings come from, by
 *  its code (`maher-muaiqly/r3`). */
export const ReciterSource = ReciterInfo.extend({ recitation: z.string().regex(/^[a-z0-9-]+\/r\d+$/) });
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
