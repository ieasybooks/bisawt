// A better copy of a file mp3quran timed: the same recording, found elsewhere
// at a quality mp3quran's file lacks (Abdul Basit's murattal is 32 kbps, 11 kHz
// there). catalog/reciters.json names it by address and pins it by sha256;
// sameRecording.ts proves it is the recording mp3quran timed, on one
// timeline, and how that timeline maps. Kept under ~/.cache/bisawt/replacements/<id>/.
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { download } from "./download.ts";
import { CACHE, surahNumber } from "./paths.ts";
import type { ReciterSource } from "./reciters.ts";

const replacementUrl = (from: string, surah: number) => from.replace("{surah:03d}", surahNumber(surah));

/** The copy that takes the place of mp3quran's file for this surah, downloaded and checked, or null. */
export async function replacement(source: ReciterSource, surah: number): Promise<string | null> {
  const sha256 = source.replace?.sha256[String(surah)];
  if (!source.replace || !sha256) return null;
  const file = join(CACHE, "replacements", source.id, `${surahNumber(surah)}.${sha256.slice(0, 12)}.mp3`);
  const url = replacementUrl(source.replace.from, surah);
  await download(url, file);
  const got = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (got !== sha256) {
    rmSync(file);
    throw new Error(`${source.id}: ${url} has sha256 ${got}, not the ${sha256} catalog/reciters.json pins; deleted it`);
  }
  return file;
}
