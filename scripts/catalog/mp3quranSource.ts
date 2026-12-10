// A reciter whose audio and timings come from an mp3quran recording (mp3quran.ts): the exact files its release
// timed, downloaded into ~/.cache/bisawt/audio/<recording>/ and checked to be those files. catalog/reciters.json can
// put a better copy of a file in its place (`replace`, replace.ts) or our re-encode of it (`reencode`, reencode.ts).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SURAHS } from "@bisawt/catalog";
import { download, inParallel } from "./download.ts";
import { scanMp3 } from "./mp3.ts";
import { audioUrl, isHafs, RELEASE, recitations, releaseTimings, requireAccepted, timingsOn, verdicts } from "./mp3quran.ts";
import { CACHE, surahNumber } from "./paths.ts";
import type { ReciterSource } from "./reciters.ts";
import type { Recording } from "./recording.ts";
import { reencoding } from "./reencode.ts";
import { replacement } from "./replace.ts";

/** Where a recording's file for a surah is downloaded to and measured from: `audio/maher-muaiqly/r3/001.mp3`. Kept by
 *  the recording, so a reciter moved to another one in catalog/reciters.json gets its files. */
const audioFile = (code: string, surah: number) => join(CACHE, "audio", code, `${surahNumber(surah)}.mp3`);

/** A reciter's mp3quran recording with its files downloaded, or why it can't be in the catalog. The build stops where
 *  the release turned a surah's timings away. */
export async function mp3quranRecording(reciter: ReciterSource): Promise<Recording | { refused: string }> {
  const recitation = (await recitations("ar")).find((r) => r.code === reciter.recitation);
  if (!recitation) return { refused: `mp3quran has no timings for ${reciter.recitation}` };
  if (!isHafs(recitation))
    return { refused: `${recitation.code} is ${recitation.riwayahs.map((r) => r.code).join(", ") || "of no stated riwayah"}, not Hafs` };
  const { code } = recitation;
  const surahs = SURAHS.map((_, i) => i + 1);
  requireAccepted(code, await verdicts(recitation.id), surahs);
  const release = await releaseTimings(recitation.id);
  await inParallel(surahs, 3, (surah) => download(audioUrl(recitation, surah), audioFile(code, surah)));
  return {
    about: `mp3quran's ${code} (${recitation.reciter.name}, ${recitation.style}), ${recitation.audio.base}, timed in release ${RELEASE}`,
    aligner: "mp3quran",
    async timed(surah) {
      const file = audioFile(code, surah);
      const data = readFileSync(file);
      const sha256 = createHash("sha256").update(data).digest("hex");
      return { file, data, sha256, ...timingsOn(code, surah, sha256, release[surah]) };
    },
    async inPlace(surah, { data }) {
      const copy = await replacement(reciter, surah);
      if (copy) return { copy };
      const listed = reciter.reencode === true || reciter.reencode?.includes(surah);
      return listed ? { reencode: reencoding(scanMp3(data)) } : null;
    },
  };
}
